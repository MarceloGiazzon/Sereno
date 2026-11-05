import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { removeAccount, removePlaylist } from "./helpers";
import { waitForMailTo } from "./mail";

// A chave do editor na conta (T124): logada, a pessoa abre `/e/<id da playlist>` sem link de edição e salva, publica e
// pré-visualiza como sempre; e quem abriu pelo link, com a sessão, pode “Guardar na minha conta”.

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
// Cadastro, página de editor compilada pelo `next dev` na primeira visita e publicação: passam dos 30 s padrão.
test.setTimeout(90_000);

const ORIGIN = "http://127.0.0.1:3000";
const PASSWORD = "uma senha boa";
const VIDEO = "Dono0000001";
const emails: string[] = [];
const tokens: string[] = [];

function identity() {
  const n = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-dono-${n}@exemplo.com`;
  emails.push(email);
  return {
    email,
    ip: `10.97.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  };
}

test.afterAll(async () => {
  for (const editToken of tokens)
    await removePlaylist({ slug: "", editToken }).catch(() => undefined);
  for (const email of emails) await removeAccount(email);
});

/** Cadastra e confirma pela API: o contexto fica **com a sessão aberta**. */
async function makeAccount(context: BrowserContext, email: string, ip: string) {
  const headers = { "x-forwarded-for": ip, "content-type": "application/json" };
  const before = Date.now();
  const signup = await context.request.post(`${ORIGIN}/api/auth/signup`, {
    headers,
    data: { email, password: PASSWORD, displayName: "Dona" },
  });
  expect(signup.status()).toBe(202);
  const mail = await waitForMailTo(email, { after: before });
  const token = new URL(mail.link!).searchParams.get("token");
  const verify = await context.request.post(`${ORIGIN}/api/auth/verify`, {
    headers,
    data: { token },
  });
  expect(verify.status()).toBe(200);
}

/** Cria um rascunho pela API (com a sessão do contexto, se houver) e devolve o token e o id. */
async function createDraft(context: BrowserContext, ip: string) {
  const created = await context.request.post(`${ORIGIN}/api/playlists`, {
    headers: { "x-forwarded-for": ip, "content-type": "application/json" },
    data: { timezone: "UTC" },
  });
  expect(created.status()).toBe(201);
  const { editToken } = (await created.json()) as { editToken: string };
  tokens.push(editToken);
  const view = await context.request.get(`${ORIGIN}/api/edit/${editToken}`, {
    headers: { "x-forwarded-for": ip },
  });
  const { playlist } = (await view.json()) as { playlist: { id: string } };
  return { editToken, id: playlist.id };
}

/** O `next dev` hidrata tarde: um campo controlado preenchido antes disso volta a ficar vazio. */
async function openEditor(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByLabel("Título")).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(
    () => {
      const el = document.querySelector("#pl-title");
      return !!el && Object.keys(el).some((key) => key.startsWith("__reactProps$"));
    },
    null,
    { timeout: 30_000 },
  );
}

test("logada, /e/<id> salva, publica e pré-visualiza, sem link de edição na tela", async ({
  page,
  context,
  browser,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, ip);
  const { id, editToken } = await createDraft(context, ip);

  await openEditor(page, `/e/${id}`);
  await page.getByLabel("Título").fill("Pela conta");
  await expect(page.getByText("Rascunho salvo")).toBeVisible();

  await page.getByLabel("Adicionar o dia 1").fill(`https://www.youtube.com/watch?v=${VIDEO}`);
  // Enter no campo, como o teclado do celular (“Ir”). O toque no “+” no celular emulado cai na barra de ações que volta ao desfocar: ver D-024.
  await page.getByLabel("Adicionar o dia 1").press("Enter");
  await expect(page.getByLabel("Música")).toHaveValue(`Faixa ${VIDEO}`, { timeout: 20_000 });

  // Quem já é dona não tem o que guardar.
  await expect(page.getByRole("button", { name: "Guardar na minha conta" })).toHaveCount(0);

  // No celular a barra de ações some enquanto um campo de texto tem foco (o teclado está aberto): desfoca antes.
  await page.locator("#new-link").blur();
  await page.getByRole("button", { name: "Publicar" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByRole("link", { name: "Abrir a playlist" })).toBeVisible({
    timeout: 20_000,
  });

  // O painel de compartilhar: o link público sim; o de edição não, e o caminho para a conta.
  await expect(page.locator("#public-link")).toBeVisible();
  await expect(page.locator("#edit-link")).toHaveCount(0);
  await expect(
    page.getByText("Esta playlist está na sua conta. Para editar, entre em Conta."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir para Conta" })).toHaveAttribute("href", "/conta");
  expect(await page.content()).not.toContain(editToken);

  // Nada foi para “Minhas playlists” do aparelho: o id da playlist não é um link de edição.
  const mine = await page.evaluate(() => localStorage.getItem("sereno-mine") ?? "");
  expect(mine).not.toContain(id);

  // A prévia, pelo mesmo endereço.
  await page.getByRole("button", { name: "Pré-visualizar" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/e/${id}/previa`, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Pela conta" })).toBeVisible();

  // Sem a sessão, o mesmo endereço é uma página que não existe (e a prévia também).
  const stranger = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const strangerPage = await stranger.newPage();
    for (const path of [`/e/${id}`, `/e/${id}/previa`]) {
      const response = await strangerPage.goto(path);
      expect(response?.status(), path).toBe(404);
    }
  } finally {
    await stranger.close();
  }
});

test("“Guardar na minha conta”: do link de edição para a conta", async ({
  page,
  context,
  browser,
}) => {
  const { email, ip } = identity();
  // A playlist nasce sem conta, num contexto à parte: só se tem o link.
  const anonymous = await browser.newContext();
  const created = await createDraft(anonymous, ip);
  await anonymous.close();

  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, ip);

  await openEditor(page, `/e/${created.editToken}`);
  const attach = page.getByRole("button", { name: "Guardar na minha conta" });
  await expect(attach).toBeVisible();
  // O dedo alcança: alvo de pelo menos 44 px, e a página não rola de lado.
  const box = (await attach.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await attach.click();
  await expect(page.getByText("Guardada na sua conta.")).toBeVisible({ timeout: 20_000 });
  await expect(attach).toHaveCount(0);

  // Agora abre pelo id, na mesma sessão, e o link de edição continua valendo para quem o tem.
  await openEditor(page, `/e/${created.id}`);
  await expect(page.getByRole("button", { name: "Guardar na minha conta" })).toHaveCount(0);
  const withLink = await context.request.get(`${ORIGIN}/api/edit/${created.editToken}`);
  expect(withLink.status()).toBe(200);
  const anonymousAgain = await browser.newContext();
  try {
    const response = await anonymousAgain.request.get(`${ORIGIN}/api/edit/${created.editToken}`);
    expect(response.status()).toBe(200);
    expect((await response.json()).access).toEqual({
      via: "token",
      owned: false,
      canAttach: false,
    });
  } finally {
    await anonymousAgain.close();
  }
});

test("sem sessão, o link de edição não oferece guardar", async ({ page, browser }) => {
  const { ip } = identity();
  const anonymous = await browser.newContext();
  const created = await createDraft(anonymous, ip);
  await anonymous.close();
  await openEditor(page, `/e/${created.editToken}`);
  await expect(page.getByRole("button", { name: "Guardar na minha conta" })).toHaveCount(0);
});
