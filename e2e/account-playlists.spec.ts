import { expect, test, type Page } from "@playwright/test";
import { ORIGIN, createDraft, loginIn, makeAccount, waitHydrated } from "./account-helpers";
import { removeAccount, removePlaylist } from "./helpers";

// “Minhas playlists” na conta (T125), no navegador a 390 px: o que se cria logado aparece em outro navegador logado,
// a página inicial lê da conta, e “Trazer do aparelho” leva para a conta as playlists que o aparelho guardava só pelo
// link de edição.

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.setTimeout(90_000);

const emails: string[] = [];
const tokens: string[] = [];

function identity() {
  const n = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-lista-${n}@exemplo.com`;
  emails.push(email);
  return {
    email,
    ip: `10.98.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  };
}

test.afterAll(async () => {
  for (const editToken of tokens)
    await removePlaylist({ slug: "", editToken }).catch(() => undefined);
  for (const email of emails) await removeAccount(email);
});

async function openAccount(page: Page) {
  await page.goto("/conta");
  await expect(page.getByRole("heading", { level: 1, name: "Conta" })).toBeVisible({
    timeout: 30_000,
  });
  await waitHydrated(page, "#account-name");
}

const mineRegion = (page: Page) => page.getByRole("region", { name: "Minhas playlists" });

test("um rascunho criado logado aparece na conta, em outro navegador logado", async ({
  context,
  browser,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, ip);
  const created = await createDraft(context, ip, "Feita pela conta");
  tokens.push(created.editToken);

  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await other.setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await loginIn(other, email, ip);
    const page = await other.newPage();
    await openAccount(page);

    const mine = mineRegion(page);
    await expect(mine.getByText("Feita pela conta")).toBeVisible();
    await expect(mine.getByText("Rascunho")).toBeVisible();
    await expect(mine.getByText("0 faixas")).toBeVisible();
    await expect(mine.getByText("Você ainda não tem playlists")).toHaveCount(0);

    // “Editar” abre o editor pelo id, sem link de edição, e o título está lá.
    await mine.getByRole("link", { name: "Editar “Feita pela conta”" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/e/${created.id}`, { timeout: 30_000 });
    await expect(page.locator("#pl-title")).toHaveValue("Feita pela conta", { timeout: 30_000 });
  } finally {
    await other.close();
  }
});

test("a conta sem playlists convida a criar; Nova playlist leva a /nova", async ({
  page,
  context,
}) => {
  const { email, ip } = identity();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, ip);
  await openAccount(page);

  const mine = mineRegion(page);
  await expect(mine.getByText("Você ainda não tem playlists na conta.")).toBeVisible();
  await expect(mine.getByRole("button", { name: /Trazer/ })).toHaveCount(0);
  const nova = mine.getByRole("link", { name: "Nova playlist" });
  expect((await nova.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await nova.click();
  await expect(page).toHaveURL(`${ORIGIN}/nova`, { timeout: 30_000 });
});

test("Trazer do aparelho: leva para a conta só o que ainda não tem dono, e a página inicial lê da conta", async ({
  page,
  context,
  browser,
}) => {
  const { email, ip } = identity();
  const bia = identity();

  // Duas playlists que o aparelho guarda só pelo link de edição: uma sem dono, outra de outra conta.
  const anonymous = await browser.newContext();
  const free = await createDraft(anonymous, ip, "Sem dono ainda");
  tokens.push(free.editToken);
  await anonymous.close();
  const biaContext = await browser.newContext();
  await makeAccount(biaContext, bia.email, bia.ip, "Bia");
  const taken = await createDraft(biaContext, bia.ip, "Da Bia");
  tokens.push(taken.editToken);
  await biaContext.close();

  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await makeAccount(context, email, ip);

  // O `localStorage` do aparelho, como o editor o deixa (`sereno-mine`).
  await page.goto("/privacidade");
  await page.evaluate(
    (entries) => localStorage.setItem("sereno-mine", JSON.stringify(entries)),
    [free, taken].map((p, i) => ({
      title: i === 0 ? "Sem dono ainda" : "Da Bia",
      slug: p.slug,
      editUrl: `/e/${p.editToken}`,
      published: false,
      updatedAt: new Date(Date.now() - i * 1000).toISOString(),
    })),
  );

  await openAccount(page);
  const mine = mineRegion(page);
  await expect(mine.getByText("Você ainda não tem playlists na conta.")).toBeVisible();
  await expect(
    mine.getByRole("heading", { name: "Trazer 2 playlists deste aparelho" }),
  ).toBeVisible();
  const bring = mine.getByRole("button", { name: "Trazer para a conta" });
  expect((await bring.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await bring.click();
  // Uma foi para a conta; a da Bia fica só no aparelho, e a tela não diz de quem ela é.
  await expect(
    mine.getByText(
      "1 playlist foi para a sua conta. As outras já são de outra conta, ou não existem mais, e ficam só neste aparelho.",
    ),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    mine.getByRole("heading", { name: /Trazer \d playlists? deste aparelho/ }),
  ).toHaveCount(0);
  await expect(mine.getByText("Sem dono ainda")).toBeVisible();
  await expect(mine.getByText("Da Bia")).toHaveCount(0);
  await expect(mine.getByText("Você ainda não tem playlists")).toHaveCount(0);

  // Quem passou a ser da conta abre pelo id; o link de edição que o aparelho tinha continua valendo.
  await mine.getByRole("link", { name: "Editar “Sem dono ainda”" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/e/${free.id}`, { timeout: 30_000 });

  // A página inicial lê da conta; o que o aparelho tem e a conta não tem fica em “Neste aparelho”.
  await page.goto("/");
  const owned = page.getByRole("region", { name: "Minhas playlists" });
  await expect(owned.getByText("Sem dono ainda")).toBeVisible({ timeout: 30_000 });
  const device = page.getByRole("region", { name: "Neste aparelho" });
  await expect(device.getByText("Da Bia")).toBeVisible();
  await expect(device.getByText("Sem dono ainda")).toHaveCount(0);

  // A conta mostra a que foi trazida também depois de recarregar, sem oferecê-la de novo.
  await openAccount(page);
  await expect(mineRegion(page).getByText("Sem dono ainda")).toBeVisible();
  await expect(page.getByText("Trazer 2 playlists deste aparelho")).toHaveCount(0);
});
