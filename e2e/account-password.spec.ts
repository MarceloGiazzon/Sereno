import { expect, test, type Page } from "@playwright/test";
import { ALLOW, MIN_FIELD_FONT, MIN_TARGET, WIDTH, audit } from "./mobile-audit";
import { removeAccount } from "./helpers";
import { clearMail, waitForMailTo } from "./mail";

// Conta com e-mail e senha no navegador (T120): criar a conta, confirmar pelo link do e-mail (falso, em
// `.sereno-mail/`), entrar, errar a senha, pedir uma nova e entrar com ela. A 390 px, com o dedo.

test.use({
  viewport: { width: WIDTH, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
});

const ORIGIN = "http://127.0.0.1:3000";
const PASSWORD = "uma senha boa";
const created: string[] = [];

/** Um e-mail novo e um IP novo por teste: o banco é o mesmo, e os limites por IP são em memória. */
function identity() {
  const n = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-${n}@exemplo.com`;
  created.push(email);
  return {
    email,
    ip: `10.99.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  };
}

test.beforeAll(async () => {
  await clearMail();
});
test.afterAll(async () => {
  for (const email of created) await removeAccount(email);
});

const statusOf = (page: Page) =>
  page.locator('[role="status"]:not(#__next-route-announcer__):not([id^="__next"])');

/** O aviso do formulário. O anunciador de rotas do Next também é `role="alert"` (vazio): fica de fora. */
const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

/** O `next dev` hidrata tarde: um campo controlado preenchido antes disso volta a ficar vazio. */
async function hydrated(page: Page, selector: string) {
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Object.keys(el).some((key) => key.startsWith("__reactProps$"));
    },
    selector,
    { timeout: 30_000 },
  );
}

async function open(page: Page, path: string, ready: string) {
  await page.goto(path);
  await expect(page.locator(ready)).toBeVisible();
  await hydrated(page, ready);
}

async function mobileAudit(page: Page, name: string) {
  const result = await page.evaluate(audit, {
    width: WIDTH,
    minTarget: MIN_TARGET,
    minFont: MIN_FIELD_FONT,
  });
  const failures = result.failures.filter(
    (f) => !ALLOW.some((a) => a.state === name && f.element.includes(a.target)),
  );
  expect(result.pointerCoarse, "o teste roda com o dedo").toBe(true);
  expect(failures, `${name}: ${JSON.stringify(failures)}`).toEqual([]);
}

async function signUp(page: Page, email: string, name = "Ana Souza", next?: string) {
  await open(
    page,
    `/criar-conta${next ? `?next=${encodeURIComponent(next)}` : ""}`,
    "#signup-name",
  );
  await page.locator("#signup-name").fill(name);
  await page.locator("#signup-email").fill(email);
  await page.locator("#signup-password").fill(PASSWORD);
  const before = Date.now();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(statusOf(page).filter({ hasText: email })).toBeVisible();
  return before;
}

test("criar conta, confirmar pelo link e ver o nome no cabeçalho", async ({ page, context }) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });

  const before = await signUp(page, email, "Ana Souza", "/");
  await expect(
    page.getByText(`Enviamos um link para ${email}. Ele vale por 24 horas.`),
  ).toBeVisible();

  const mail = await waitForMailTo(email, { after: before });
  expect(mail.subject).toBe("Confirme seu e-mail no Sereno");
  expect(mail.link).toContain("/verificar-email?token=");

  // Abrir o link NÃO confirma nada (D10): a página só mostra o botão. Abrir de novo, também não.
  await page.goto(mail.link!);
  await expect(page.getByRole("heading", { level: 1, name: "Confirmar o e-mail" })).toBeVisible();
  await page.goto(mail.link!);
  const confirm = page.getByRole("button", { name: "Confirmar meu e-mail" });
  await expect(confirm).toBeVisible();
  await hydrated(page, "button.btn--primary");
  await mobileAudit(page, "/verificar-email");

  await confirm.click();
  // O `next` do cadastro era "/": a página inicial, já com o nome da conta no cabeçalho.
  await expect(page).toHaveURL(`${ORIGIN}/`);
  const account = page.locator(".app-header").getByRole("link", { name: "Ana Souza" });
  await expect(account).toHaveAttribute("href", "/conta");
  await expect(page.locator(".app-header").getByRole("link", { name: "Entrar" })).toHaveCount(0);

  // O token foi gasto: o mesmo link agora diz que venceu.
  await page.goto(mail.link!);
  await hydrated(page, "button.btn--primary");
  await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
  await expect(alertOf(page)).toContainText("Este link venceu ou já foi usado.");
  await expect(page.getByRole("link", { name: "Ir para Entrar" })).toBeVisible();
});

test("erros de campo ao lado do campo, com o foco no primeiro", async ({ page, context }) => {
  const { ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await open(page, "/criar-conta", "#signup-name");

  await page.getByRole("button", { name: "Criar conta" }).click();
  const name = page.locator("#signup-name");
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#signup-name-error")).toHaveText(
    "Digite o seu nome, com até 60 caracteres.",
  );
  await expect(name).toHaveAttribute("aria-describedby", /signup-name-error/);
  await expect(page.locator("#signup-email-error")).toHaveText(
    "Digite um e-mail válido, como nome@exemplo.com.",
  );
  await expect(page.locator("#signup-password-error")).toHaveText(
    "A senha precisa de pelo menos 8 caracteres.",
  );
  await expect(page).toHaveURL(`${ORIGIN}/criar-conta`); // nada foi enviado

  await name.fill("Ana");
  await page.locator("#signup-email").fill("ana@exemplo");
  await page.locator("#signup-password").fill("1234567");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.locator("#signup-email")).toBeFocused();
  await expect(page.locator("#signup-name-error")).toHaveCount(0); // o erro do nome saiu
  await expect(page.locator("#signup-password-error")).toHaveText(
    "A senha precisa de pelo menos 8 caracteres.",
  );
  await mobileAudit(page, "/criar-conta com erros");
});

test("mostrar a senha troca o tipo do campo e diz o estado", async ({ page, context }) => {
  const { ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await open(page, "/entrar", "#login-email");
  const password = page.locator("#login-password");
  await password.fill("segredo123");
  const toggle = page.getByRole("button", { name: "Mostrar a senha" });
  await expect(password).toHaveAttribute("type", "password");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Ocultar a senha" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(password).toHaveValue("segredo123"); // o que se digitou fica
  await mobileAudit(page, "/entrar");
});

test("entrar: senha errada, e-mail por confirmar (com reenvio) e depois certo", async ({
  page,
  context,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });

  // A conta existe, mas o e-mail ainda não foi confirmado.
  const first = await signUp(page, email);
  const firstMail = await waitForMailTo(email, { after: first });

  await open(page, "/entrar", "#login-email");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill("errada!!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(alertOf(page)).toContainText("E-mail ou senha incorretos.");
  await expect(page.getByRole("button", { name: "Reenviar o link" })).toHaveCount(0); // não revela nada

  await page.locator("#login-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(alertOf(page)).toContainText("Confirme o seu e-mail antes de entrar");
  const resend = page.getByRole("button", { name: "Reenviar o link" });
  await expect(resend).toBeVisible();

  const before = Date.now();
  await resend.click();
  await expect(statusOf(page)).toContainText("enviamos outro link");
  const secondMail = await waitForMailTo(email, { after: before });
  expect(secondMail.link).not.toBe(firstMail.link);

  // O link novo confirma e entra; o primeiro já não vale (um pedido novo invalida o anterior).
  await page.goto(firstMail.link!);
  await hydrated(page, "button.btn--primary");
  await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
  await expect(alertOf(page)).toContainText("Este link venceu ou já foi usado.");

  await page.goto(secondMail.link!);
  await hydrated(page, "button.btn--primary");
  await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
  await expect(page).toHaveURL(/\/conta$/); // o padrão; a tela chega na T123 (404 até lá)
  await page.goto("/");
  await expect(page.locator(".app-header").getByRole("link", { name: "Ana Souza" })).toBeVisible();
});

test("esqueci a senha, nova senha e entrar só com a nova", async ({ page, context, request }) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  const headers = { "x-forwarded-for": ip, "content-type": "application/json" };

  // Uma conta pronta (cadastrada e confirmada pela API, sem passar pelas telas).
  const before = Date.now();
  expect(
    (
      await request.post(`${ORIGIN}/api/auth/signup`, {
        headers,
        data: { email, password: PASSWORD, displayName: "Ana" },
      })
    ).status(),
  ).toBe(202);
  const verify = await waitForMailTo(email, { after: before });
  const token = new URL(verify.link!).searchParams.get("token");
  expect(
    (await request.post(`${ORIGIN}/api/auth/verify`, { headers, data: { token } })).status(),
  ).toBe(200);

  await open(page, "/entrar", "#login-email");
  await page.getByRole("link", { name: "Esqueci a senha" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/esqueci-senha`);
  await hydrated(page, "#forgot-email");

  await page.getByRole("button", { name: "Enviar o link" }).click();
  await expect(page.locator("#forgot-email")).toBeFocused();
  await expect(page.locator("#forgot-email-error")).toBeVisible();

  const asked = Date.now();
  await page.locator("#forgot-email").fill(email);
  await page.getByRole("button", { name: "Enviar o link" }).click();
  await expect(statusOf(page)).toContainText(
    "Se houver uma conta com este e-mail, enviamos um link.",
  );
  const resetMail = await waitForMailTo(email, { after: asked });
  expect(resetMail.subject).toBe("Nova senha no Sereno");
  expect(resetMail.link).toContain("/redefinir-senha?token=");

  // As duas senhas precisam ser iguais.
  await page.goto(resetMail.link!);
  await hydrated(page, "#reset-password");
  await mobileAudit(page, "/redefinir-senha");
  await page.locator("#reset-password").fill("uma senha novinha");
  await page.locator("#reset-repeat").fill("outra coisa");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator("#reset-repeat")).toBeFocused();
  await expect(page.locator("#reset-repeat-error")).toHaveText(
    "As duas senhas precisam ser iguais.",
  );

  await page.locator("#reset-repeat").fill("uma senha novinha");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).toHaveURL(/\/conta$/);

  // Sair (a tela Conta, com o botão, chega na T123) e entrar de novo: só a senha nova vale.
  await page.request.post(`${ORIGIN}/api/auth/logout`);
  await context.clearCookies();
  await open(page, "/entrar", "#login-email");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(alertOf(page)).toContainText("E-mail ou senha incorretos.");
  await page.locator("#login-password").fill("uma senha novinha");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/conta$/);

  // O link da nova senha vale uma vez só.
  await page.goto(resetMail.link!);
  await hydrated(page, "#reset-password");
  await page.locator("#reset-password").fill("mais uma senha nova");
  await page.locator("#reset-repeat").fill("mais uma senha nova");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(alertOf(page)).toContainText("Este link venceu ou já foi usado.");
  await expect(page.getByRole("link", { name: "Pedir outro link" })).toBeVisible();
});

test("o botão fica ocupado enquanto o servidor responde, e um segundo toque não manda de novo", async ({
  page,
  context,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await open(page, "/entrar", "#login-email");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill("qualquer coisa");

  let requests = 0;
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/auth/login", async (route) => {
    requests += 1;
    await held;
    await route.continue();
  });

  const submit = page.getByRole("button", { name: "Entrar", exact: true });
  await submit.click();
  const busy = page.getByRole("button", { name: "Entrando…" });
  await expect(busy).toBeVisible();
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(busy).toBeFocused(); // o foco não se perde (T103)
  await busy.click({ force: true }); // um segundo toque
  await page.keyboard.press("Enter");
  release();
  await expect(alertOf(page)).toContainText("E-mail ou senha incorretos.");
  expect(requests).toBe(1);
});

test("as telas de conta cabem a 390 px, no claro e no escuro, sem rolagem lateral", async ({
  page,
  context,
}) => {
  const { ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  const screens: [string, string][] = [
    ["/entrar", "#login-email"],
    ["/criar-conta", "#signup-name"],
    ["/esqueci-senha", "#forgot-email"],
    ["/redefinir-senha?token=k7Qx9mPz2LwRa1B2c3D4e5F6", "#reset-password"],
    ["/verificar-email?token=k7Qx9mPz2LwRa1B2c3D4e5F6", "button.btn--primary"],
    ["/verificar-email", ".btn--block"], // sem token: a mensagem de link vencido
  ];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [path, ready] of screens) {
      await open(page, path, ready);
      await mobileAudit(page, `${path} (${scheme})`);
    }
  }
});
