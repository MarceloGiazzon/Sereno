import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ALLOW, MIN_FIELD_FONT, MIN_TARGET, WIDTH, audit } from "./mobile-audit";
import {
  fixedPlaylist,
  giveToAccount,
  playlistExists,
  removeAccount,
  removeAccountBySub,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";
import { waitForMailTo } from "./mail";

// A tela Conta (T123) no navegador, a 390 px com o dedo: nome e língua, trocar a senha (e derrubar as outras
// sessões), ligar e desligar o Google, a conta do Facebook sem e-mail, sair, sair de todos e apagar a conta.

test.use({
  viewport: { width: WIDTH, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
});

const ORIGIN = "http://127.0.0.1:3000";
const PASSWORD = "uma senha boa";
const emails: string[] = [];
const subs: string[] = [];
const playlists: SeededPlaylist[] = [];

function identity(prefix = "acc") {
  const n = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-${prefix}-${n}@exemplo.com`;
  emails.push(email);
  return {
    email,
    sub: `${prefix}-${n}`,
    ip: `10.96.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  };
}

test.afterAll(async () => {
  for (const playlist of playlists) await removePlaylist(playlist).catch(() => undefined);
  for (const sub of subs) await removeAccountBySub(sub);
  for (const email of emails) await removeAccount(email);
});

const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
const statusOf = (page: Page) => page.locator('[role="status"]:not(#__next-route-announcer__)');

/** O `next dev` hidrata tarde: um campo controlado preenchido antes disso volta a ficar vazio. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("#account-name")).toBeVisible();
  await page.waitForFunction(
    () => {
      const el = document.querySelector("#account-name");
      return !!el && Object.keys(el).some((key) => key.startsWith("__reactProps$"));
    },
    null,
    { timeout: 30_000 },
  );
}

/** Cadastra e confirma pela API: o contexto fica **com a sessão aberta**. */
async function makeAccount(context: BrowserContext, email: string, name: string, ip: string) {
  const headers = { "x-forwarded-for": ip, "content-type": "application/json" };
  const request = context.request;
  const before = Date.now();
  expect(
    (
      await request.post(`${ORIGIN}/api/auth/signup`, {
        headers,
        data: { email, password: PASSWORD, displayName: name },
      })
    ).status(),
  ).toBe(202);
  const mail = await waitForMailTo(email, { after: before });
  const token = new URL(mail.link!).searchParams.get("token");
  expect(
    (await request.post(`${ORIGIN}/api/auth/verify`, { headers, data: { token } })).status(),
  ).toBe(200);
}

async function loginIn(context: BrowserContext, email: string, ip: string, password = PASSWORD) {
  const response = await context.request.post(`${ORIGIN}/api/auth/login`, {
    headers: { "x-forwarded-for": ip, "content-type": "application/json" },
    data: { email, password },
  });
  expect(response.status()).toBe(200);
}

async function audited(page: Page, name: string) {
  const result = await page.evaluate(audit, {
    width: WIDTH,
    minTarget: MIN_TARGET,
    minFont: MIN_FIELD_FONT,
  });
  const failures = result.failures.filter(
    (f) => !ALLOW.some((a) => a.state === name && f.element.includes(a.target)),
  );
  expect(failures, `${name}: ${JSON.stringify(failures)}`).toEqual([]);
}

test("sem sessão, /conta leva a /entrar e volta para cá depois de entrar", async ({
  page,
  context,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, "Ana Souza", ip);
  await context.clearCookies();

  await page.goto("/conta");
  await expect(page).toHaveURL(`${ORIGIN}/entrar?next=%2Fconta`);
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("#login-email") ?? {}).some((k) =>
      k.startsWith("__reactProps$"),
    ),
  );
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  // A primeira visita de verdade à tela compila a página no `next dev`: dá mais tempo que o padrão.
  await expect(page).toHaveURL(`${ORIGIN}/conta`, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Conta" })).toBeVisible();
});

test("mudar o nome e a língua dos e-mails", async ({ page, context }) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, "Ana Souza", ip);
  await open(page, "/conta");

  // Um nome vazio não vai ao servidor: erro ao lado do campo, com o foco nele.
  await page.locator("#account-name").fill("   ");
  await page.getByRole("button", { name: "Salvar o nome" }).click();
  await expect(page.locator("#account-name")).toBeFocused();
  await expect(page.locator("#account-name-error")).toHaveText(
    "Digite o seu nome, com até 60 caracteres.",
  );

  await page.locator("#account-name").fill("Ana Maria");
  await page.getByRole("button", { name: "Salvar o nome" }).click();
  await expect(statusOf(page)).toContainText("Nome salvo.");
  await page.reload();
  await expect(page.locator(".app-header").getByRole("link", { name: "Ana Maria" })).toBeVisible();

  await open(page, "/conta");
  await page.locator("#account-locale").selectOption("es");
  await expect(statusOf(page)).toContainText("Língua salva.");
  await page.reload();
  await expect(page.locator("#account-locale")).toHaveValue("es");
});

test("trocar a senha: a atual errada avisa, a certa derruba as outras sessões e a antiga deixa de valer", async ({
  page,
  context,
  browser,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, "Ana Souza", ip);

  // Outro aparelho, com a mesma conta.
  const other = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  await loginIn(other, email, ip);
  const otherPage = await other.newPage();
  await otherPage.goto("/conta");
  await expect(otherPage.getByRole("heading", { level: 1, name: "Conta" })).toBeVisible();

  await open(page, "/conta");
  await page.locator("#account-password-current").fill("errada!!");
  await page.locator("#account-password-new").fill("uma senha novinha");
  await page.locator("#account-password-repeat").fill("uma senha novinha");
  await page.getByRole("button", { name: "Salvar a senha" }).click();
  await expect(alertOf(page)).toContainText("E-mail ou senha incorretos.");

  await page.locator("#account-password-current").fill(PASSWORD);
  await page.getByRole("button", { name: "Salvar a senha" }).click();
  await expect(statusOf(page)).toContainText("Senha salva. Você saiu dos outros aparelhos.");
  await expect(page.locator("#account-password-new")).toHaveValue(""); // a senha não fica na tela

  // Este aparelho continua entrado (ganhou um cookie novo); o outro caiu.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Conta" })).toBeVisible();
  await otherPage.goto("/conta");
  await expect(otherPage).toHaveURL(`${ORIGIN}/entrar?next=%2Fconta`);
  await other.close();

  // A antiga não entra mais; a nova, sim.
  const headers = { "x-forwarded-for": ip, "content-type": "application/json" };
  expect(
    (
      await page.request.post(`${ORIGIN}/api/auth/login`, {
        headers,
        data: { email, password: PASSWORD },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await page.request.post(`${ORIGIN}/api/auth/login`, {
        headers,
        data: { email, password: "uma senha novinha" },
      })
    ).status(),
  ).toBe(200);
});

test("ligar e desligar o Google, e o Google que já é de outra conta", async ({ page, context }) => {
  const { email, sub, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, "Ana Souza", ip);
  subs.push(sub);
  await open(page, "/conta");

  const methods = page.locator("section[aria-labelledby='account-methods']");
  await expect(methods.getByText("Google")).toBeVisible();
  await expect(methods.getByText("· Não ligado").first()).toBeVisible();
  await methods.getByRole("link", { name: "Ligar" }).first().click(); // o Google é o primeiro

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Google (provedor falso");
  await page.locator('input[name="sub"]').fill(sub);
  await page.locator('input[name="email"]').fill(email);
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page).toHaveURL(`${ORIGIN}/conta`); // voltou, sem abrir outra sessão
  await expect(methods.getByText("· Ligado")).toBeVisible();

  await open(page, "/conta");
  await methods.getByRole("button", { name: "Desligar" }).click();
  await expect(statusOf(page)).toContainText("Google desligado.");
  await expect(methods.getByText("· Ligado")).toHaveCount(0);

  // Outra conta liga esse mesmo Google; ao tentar de novo na primeira: aviso, nada muda.
  const second = identity("outra");
  const other = await page
    .context()
    .browser()!
    .newContext({
      extraHTTPHeaders: { "x-forwarded-for": second.ip },
      viewport: { width: WIDTH, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
  await makeAccount(other, second.email, "Bia", second.ip);
  const otherPage = await other.newPage();
  await open(otherPage, "/conta");
  await otherPage
    .locator("section[aria-labelledby='account-methods']")
    .getByRole("link", { name: "Ligar" })
    .first()
    .click();
  await otherPage.locator('input[name="sub"]').fill(sub);
  await otherPage.getByRole("button", { name: "Continuar" }).click();
  await expect(otherPage).toHaveURL(`${ORIGIN}/conta`);
  await other.close();

  await open(page, "/conta");
  await methods.getByRole("link", { name: "Ligar" }).first().click();
  await page.locator('input[name="sub"]').fill(sub);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/conta?erro=identidade-em-uso&provedor=google`);
  await expect(alertOf(page)).toContainText(
    "Essa conta do Google já está ligada a outra conta do Sereno.",
  );
});

test("a conta do Facebook, sem e-mail: não desliga a última forma de entrar; põe um e-mail e cria uma senha", async ({
  page,
  context,
}) => {
  const { email, sub, ip } = identity("fb");
  subs.push(sub);
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });

  await page.goto("/entrar?next=%2Fconta");
  await page.getByRole("link", { name: "Continuar com Facebook" }).click();
  await page.locator('input[name="sub"]').fill(sub);
  await page.locator('input[name="email"]').fill("");
  await page.locator('input[name="name"]').fill("Ana do Facebook");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/conta`);
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("#account-name") ?? {}).some((k) =>
      k.startsWith("__reactProps$"),
    ),
  );

  const methods = page.locator("section[aria-labelledby='account-methods']");
  await expect(page.getByText("Esta conta não tem e-mail.")).toBeVisible();
  await expect(
    methods.getByText("Para criar uma senha, adicione primeiro um e-mail."),
  ).toBeVisible();
  await expect(page.locator("#account-password-new")).toHaveCount(0);

  // A única forma de entrar: o servidor recusa, com o texto dele.
  await methods.getByRole("button", { name: "Desligar" }).click();
  await expect(alertOf(page)).toContainText("Esta é a sua única forma de entrar");
  await expect(methods.getByText("· Ligado")).toBeVisible();

  // Pôr um e-mail: nasce não confirmado, e o link confirma.
  const before = Date.now();
  await page.locator("#account-add-email").fill(email);
  await page.getByRole("button", { name: "Enviar o link de confirmação" }).click();
  await expect(statusOf(page)).toContainText(`Enviamos um link para ${email}.`);
  const mail = await waitForMailTo(email, { after: before });
  await page.goto(mail.link!);
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("button.btn--primary") ?? {}).some((k) =>
      k.startsWith("__reactProps$"),
    ),
  );
  await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/conta`);

  // Agora há e-mail: dá para criar uma senha, e o Facebook já pode ser desligado.
  await open(page, "/conta");
  await expect(page.getByText("Confirmado")).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Criar uma senha" })).toBeVisible();
  await page.locator("#account-password-new").fill("uma senha novinha");
  await page.locator("#account-password-repeat").fill("uma senha novinha");
  await page.getByRole("button", { name: "Salvar a senha" }).click();
  await expect(statusOf(page)).toContainText("Senha salva.");
  await expect(page.getByRole("heading", { level: 3, name: "Trocar a senha" })).toBeVisible();
  await methods.getByRole("button", { name: "Desligar" }).click();
  await expect(statusOf(page)).toContainText("Facebook desligado.");
});

test("Sair, e Sair de todos os aparelhos", async ({ page, context, browser }) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, "Ana Souza", ip);
  await open(page, "/conta");

  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(page.locator(".app-header").getByRole("link", { name: "Entrar" })).toBeVisible();
  await page.goto("/conta");
  await expect(page).toHaveURL(`${ORIGIN}/entrar?next=%2Fconta`);

  // De todos: o outro aparelho também cai.
  await loginIn(context, email, ip);
  const other = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  await loginIn(other, email, ip);
  const otherPage = await other.newPage();
  await otherPage.goto("/conta");
  await expect(otherPage.getByRole("heading", { level: 1, name: "Conta" })).toBeVisible();

  await open(page, "/conta");
  await page.getByRole("button", { name: "Sair de todos os aparelhos" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/entrar`);
  await otherPage.goto("/conta");
  await expect(otherPage).toHaveURL(`${ORIGIN}/entrar?next=%2Fconta`);
  await other.close();
});

for (const keep of [false, true]) {
  test(`apagar a conta ${keep ? "e manter as playlists (caixa desmarcada)" : "junto com as playlists (caixa marcada)"}`, async ({
    page,
    context,
  }) => {
    const { email, ip } = identity(keep ? "keep" : "del");
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await makeAccount(context, email, "Ana Souza", ip);
    const playlist = await seedPlaylist(
      fixedPlaylist(`Da conta ${keep ? "mantida" : "apagada"}`, [
        { id: "ContaApag01", title: "Primeira", artist: "Ana", note: "Para o primeiro dia." },
      ]),
    );
    playlists.push(playlist);
    await giveToAccount(playlist.slug, email);

    await open(page, "/conta");
    await page.getByRole("button", { name: "Apagar a conta" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Apagar a conta?" })).toBeVisible();
    const check = dialog.getByRole("checkbox", {
      name: /Apagar também as 1 playlists que eu criei/,
    });
    await expect(check).toBeChecked(); // marcada por padrão (R26-6)
    if (keep) await check.uncheck();

    // O botão só vale depois de digitar o e-mail certo.
    const confirm = dialog.getByRole("button", { name: "Apagar a conta" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(`Para confirmar, digite ${email}`).fill("errado@exemplo.com");
    await expect(confirm).toBeDisabled();
    await audited(page, "/conta com o diálogo de apagar");
    await dialog.getByLabel(`Para confirmar, digite ${email}`).fill(email.toUpperCase());
    await expect(confirm).toBeEnabled();

    await confirm.click();
    await expect(page).toHaveURL(`${ORIGIN}/`);
    await expect(page.locator(".app-header").getByRole("link", { name: "Entrar" })).toBeVisible();
    // A conta acabou: nem entrar com ela dá.
    const headers = { "x-forwarded-for": ip, "content-type": "application/json" };
    expect(
      (
        await page.request.post(`${ORIGIN}/api/auth/login`, {
          headers,
          data: { email, password: PASSWORD },
        })
      ).status(),
    ).toBe(401);
    expect(await playlistExists(playlist.slug)).toBe(keep);
    if (keep) {
      // Sem dono, mas continua abrindo pelo link de edição.
      expect((await page.request.get(`${ORIGIN}/api/edit/${playlist.editToken}`)).status()).toBe(
        200,
      );
    }
  });
}

test("cancelar o diálogo de apagar não apaga nada", async ({ page, context }) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, "Ana Souza", ip);
  await open(page, "/conta");
  await page.getByRole("button", { name: "Apagar a conta" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Conta" })).toBeVisible();
});

test("a tela Conta cabe a 390 px, no claro e no escuro, com alvos de 44 px e sem rolagem lateral", async ({
  page,
  context,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, "Ana Souza", ip);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, "/conta");
    await audited(page, `/conta (${scheme})`);
  }
});
