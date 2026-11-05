import { expect, test, type Page } from "@playwright/test";
import { ALLOW, MIN_FIELD_FONT, MIN_TARGET, WIDTH, audit } from "./mobile-audit";
import { removeAccount, removeAccountBySub } from "./helpers";
import { waitForMailTo } from "./mail";

// Entrar com Google (T121) com o provedor FALSO (`SERENO_FAKE_OAUTH=1`): a "tela do Google" é um formulário local
// que o teste preenche como uma pessoa faria. Cobre as regras 1, 2, 3 e 5 de 12 · 8.4, no navegador.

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

function identity() {
  const n = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-oauth-${n}@exemplo.com`;
  const sub = `g-${n}`;
  emails.push(email);
  subs.push(sub);
  return {
    email,
    sub,
    ip: `10.97.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  };
}

test.afterAll(async () => {
  for (const sub of subs) await removeAccountBySub(sub);
  for (const email of emails) await removeAccount(email);
});

/** O aviso do formulário. O anunciador de rotas do Next também é `role="alert"` (vazio): fica de fora. */
const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

/** Toca em “Continuar com Google”, preenche a tela falsa do Google e continua. */
async function continueWithGoogle(
  page: Page,
  profile: { sub: string; email: string; name: string; verified?: boolean },
  next = "/",
) {
  await page.goto(`/entrar?next=${encodeURIComponent(next)}`);
  await page.getByRole("link", { name: "Continuar com Google" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Google (provedor falso");
  await page.locator('input[name="sub"]').fill(profile.sub);
  await page.locator('input[name="email"]').fill(profile.email);
  await page.locator('input[name="name"]').fill(profile.name);
  const verified = page.locator('input[name="verified"]');
  if ((profile.verified ?? true) !== (await verified.isChecked())) await verified.click();
  await page.getByRole("button", { name: "Continuar" }).click();
}

const headerAccount = (page: Page, name: string) =>
  page.locator(".app-header").getByRole("link", { name });

async function apiSignUpVerified(page: Page, email: string, name: string, ip: string) {
  const headers = { "x-forwarded-for": ip, "content-type": "application/json" };
  const before = Date.now();
  expect(
    (
      await page.request.post(`${ORIGIN}/api/auth/signup`, {
        headers,
        data: { email, password: PASSWORD, displayName: name },
      })
    ).status(),
  ).toBe(202);
  const mail = await waitForMailTo(email, { after: before });
  const token = new URL(mail.link!).searchParams.get("token");
  expect(
    (await page.request.post(`${ORIGIN}/api/auth/verify`, { headers, data: { token } })).status(),
  ).toBe(200);
  await page.request.post(`${ORIGIN}/api/auth/logout`);
  await page.context().clearCookies();
}

test("o Google novo cria a conta e entra; voltar com a mesma pessoa entra na mesma conta", async ({
  page,
  context,
}) => {
  const { email, sub, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });

  await continueWithGoogle(page, { sub, email, name: "Ana do Google" });
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(headerAccount(page, "Ana do Google")).toHaveAttribute("href", "/conta");

  // Sair e entrar de novo com o mesmo identificador, mesmo com outro nome: é a mesma conta (regra 1).
  await page.request.post(`${ORIGIN}/api/auth/logout`);
  await context.clearCookies();
  await continueWithGoogle(page, { sub, email, name: "Outro Nome" });
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(headerAccount(page, "Ana do Google")).toBeVisible();
  await expect(headerAccount(page, "Outro Nome")).toHaveCount(0);
});

test("o Google com o e-mail de uma conta verificada liga a ela, sem mexer na senha nem no nome", async ({
  page,
  context,
}) => {
  const { email, sub, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await apiSignUpVerified(page, email, "Ana da Senha", ip);

  await continueWithGoogle(page, { sub, email, name: "Nome do Google" });
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(headerAccount(page, "Ana da Senha")).toBeVisible(); // a conta de antes, não uma nova
  await expect(headerAccount(page, "Nome do Google")).toHaveCount(0);

  // A senha de antes continua valendo (regra 2).
  await page.request.post(`${ORIGIN}/api/auth/logout`);
  const login = await page.request.post(`${ORIGIN}/api/auth/login`, {
    headers: { "x-forwarded-for": ip, "content-type": "application/json" },
    data: { email, password: PASSWORD },
  });
  expect(login.status()).toBe(200);
});

test("o Google com o e-mail de uma conta NÃO verificada a assume e apaga a senha de quem cadastrou antes", async ({
  page,
  context,
}) => {
  const { email, sub, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  const headers = { "x-forwarded-for": ip, "content-type": "application/json" };
  // Alguém cadastrou o e-mail da Ana antes dela, com a senha dele, e nunca confirmou.
  expect(
    (
      await page.request.post(`${ORIGIN}/api/auth/signup`, {
        headers,
        data: { email, password: "senha do impostor", displayName: "Impostor" },
      })
    ).status(),
  ).toBe(202);

  await continueWithGoogle(page, { sub, email, name: "Ana de Verdade" });
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(headerAccount(page, "Impostor")).toBeVisible(); // é a mesma conta, agora verificada pelo Google

  await page.request.post(`${ORIGIN}/api/auth/logout`);
  const stolen = await page.request.post(`${ORIGIN}/api/auth/login`, {
    headers,
    data: { email, password: "senha do impostor" },
  });
  expect(stolen.status()).toBe(401); // a senha dele não entra mais (regra 3)
});

test("sem a caixa de e-mail verificado, nasce uma conta sem e-mail e a conta de antes não é tocada", async ({
  page,
  context,
}) => {
  const { email, sub, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await apiSignUpVerified(page, email, "Ana da Senha", ip);

  await continueWithGoogle(page, { sub, email, name: "Alguém Sem Prova", verified: false });
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(headerAccount(page, "Alguém Sem Prova")).toBeVisible();
  await expect(headerAccount(page, "Ana da Senha")).toHaveCount(0);
});

test("a volta sem a ida (ou de outra janela) mostra o aviso e não cria nada", async ({
  page,
  context,
}) => {
  const { ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await page.goto("/api/auth/google/callback?code=qualquer&state=qualquer");
  await expect(page).toHaveURL(`${ORIGIN}/entrar?erro=state`);
  await expect(alertOf(page)).toContainText("O pedido de entrada venceu ou veio de outra janela.");
  await expect(page.locator(".app-header").getByRole("link", { name: "Conta" })).toHaveCount(0);
});

test("cancelar na tela do provedor volta ao Entrar com o aviso", async ({ page, context }) => {
  const { ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await page.goto("/api/auth/google/start");
  await page.goto("/api/auth/google/callback?error=access_denied"); // o que o Google faz ao tocar em “Cancelar”
  await expect(page).toHaveURL(`${ORIGIN}/entrar?erro=cancelado`);
  await expect(alertOf(page)).toContainText("Você cancelou a entrada.");
});

test("os botões e a tela falsa cabem a 390 px, no claro e no escuro, com alvos de 44 px", async ({
  page,
  context,
}) => {
  const { ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/entrar");
    await expect(page.getByRole("link", { name: "Continuar com Google" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Continuar com Facebook" })).toBeVisible();
    await page.waitForFunction(() =>
      Object.keys(document.querySelector("#login-email") ?? {}).some((k) =>
        k.startsWith("__reactProps$"),
      ),
    );
    const result = await page.evaluate(audit, {
      width: WIDTH,
      minTarget: MIN_TARGET,
      minFont: MIN_FIELD_FONT,
    });
    const failures = result.failures.filter(
      (f) => !ALLOW.some((a) => f.element.includes(a.target)),
    );
    expect(failures, `/entrar (${scheme}): ${JSON.stringify(failures)}`).toEqual([]);
  }
});
