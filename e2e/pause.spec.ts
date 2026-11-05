import { expect, test, type Page } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

// Despublicar é pausar (T126, D7): o criador pausa pelo editor, quem abre o link vê que a playlist está pausada, e
// publicar de novo a devolve no mesmo endereço. A 390 px, com o dedo.

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.setTimeout(90_000);

const TITLE = "Para pausar";
const NOTE = "BILHETE_DA_PRIMEIRA que ninguém lê pausada.";
let playlist: SeededPlaylist;

test.beforeEach(async () => {
  playlist = await seedPlaylist(
    fixedPlaylist(TITLE, [
      { id: "Pausar00001", title: "Faixa Um", artist: "Ana", note: NOTE },
      { id: "Pausar00002", title: "Faixa Dois", artist: "Ana", note: "Outro bilhete aqui." },
    ]),
  );
});
test.afterEach(async () => {
  await removePlaylist(playlist).catch(() => undefined);
});

/** “Despublicar” fica em “Mais opções”, que começa fechada. */
async function openUnpublishDialog(page: Page) {
  const more = page.getByRole("button", { name: "Mais opções" });
  const unpublish = page.getByRole("button", { name: "Despublicar", exact: true });
  // O `next dev` hidrata tarde: repete o clique enquanto a seção não abriu.
  await expect(async () => {
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click({ timeout: 2_000 });
    await expect(unpublish).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await unpublish.click();
}

test("pausar pelo editor, ver a mensagem no link e publicar de novo no mesmo endereço", async ({
  page,
  context,
  request,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(3, 12)));
  await page.goto(`/e/${playlist.editToken}`);

  // No ar: o atalho para a playlist, e nada de “Publicar de novo”.
  await expect(page.getByRole("link", { name: "Abrir a playlist" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("button", { name: "Publicar de novo" })).toHaveCount(0);

  await openUnpublishDialog(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText("Despublicar “Para pausar”?");
  await expect(dialog).toContainText("A playlist fica pausada");
  // Cancelar não pausa nada.
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  expect(
    (await (await request.get(`/api/edit/${playlist.editToken}`)).json()).playlist.status,
  ).toBe("published");

  await openUnpublishDialog(page);
  await page.getByRole("dialog").getByRole("button", { name: "Despublicar", exact: true }).click();

  // Pausada: o aviso, o botão para voltar e o painel de compartilhar (o endereço continua).
  const republish = page.getByRole("button", { name: "Publicar de novo" });
  await expect(republish).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/^Pausada: quem abrir o link vê que ela está pausada/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir a playlist" })).toHaveCount(0);
  await expect(page.locator("#public-link")).toHaveValue(new RegExp(`/p/${playlist.slug}$`));
  expect((await republish.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  // Quem abre o link vê que está pausada, com o título e nada mais.
  const listener = await context.newPage();
  await listener.goto(`/p/${playlist.slug}`);
  await expect(listener.getByRole("heading", { level: 1 })).toHaveText(
    "Esta playlist está pausada por quem criou.",
  );
  await expect(listener.getByText(TITLE)).toBeVisible();
  await expect(listener.locator("body")).not.toContainText("Faixa Um");
  await expect(listener.locator("body")).not.toContainText("BILHETE_DA_PRIMEIRA");
  // Nada mais responde: nota, .ics e feed são 404 como num rascunho.
  for (const path of [
    `/api/p/${playlist.slug}`,
    `/api/p/${playlist.slug}/tracks/1/note`,
    `/p/${playlist.slug}/calendario.ics`,
    `/p/${playlist.slug}/feed.xml`,
  ]) {
    expect((await request.get(path, { headers: clockAt(dec(3, 12)) })).status(), path).toBe(404);
  }
  await listener.close();

  // Publicar de novo: sem pedir confirmação, no mesmo endereço.
  await republish.click();
  await expect(page.getByRole("link", { name: "Abrir a playlist" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("button", { name: "Publicar de novo" })).toHaveCount(0);
  await expect(page.getByText(/^Pausada: quem abrir o link/)).toHaveCount(0);

  const again = await context.newPage();
  await again.goto(`/p/${playlist.slug}`);
  await expect(again.getByRole("heading", { level: 1 })).toHaveText(TITLE, { timeout: 30_000 });
  await expect(again.locator("#today-title")).toHaveText("Faixa Dois");
  expect((await request.get(`/p/${playlist.slug}/feed.xml`)).status()).toBe(200);
  await again.close();
});

test("com o relógio andando, as faixas que chegariam durante a pausa aparecem liberadas ao voltar", async ({
  page,
  context,
  request,
}) => {
  // Pausa no dia 1 (só a faixa 1 chegou) e volta no dia 3 (as faixas 1 e 2 chegaram).
  const headers = (ms: number) => clockAt(ms);
  const pause = await request.post(`/api/edit/${playlist.editToken}/unpublish`, {
    headers: headers(dec(1, 12)),
  });
  expect(pause.status()).toBe(200);

  const resume = await request.post(`/api/edit/${playlist.editToken}/publish`, {
    headers: headers(dec(3, 12)),
  });
  expect(resume.status()).toBe(200);

  await context.setExtraHTTPHeaders(headers(dec(3, 12)));
  await page.goto(`/p/${playlist.slug}`);
  await expect(page.locator("#today-title")).toHaveText("Faixa Dois", { timeout: 30_000 });
  await expect(page.getByText("Faixa Um")).toBeVisible();
});

test("a playlist pausada continua pausada depois de recarregar o editor", async ({ page }) => {
  await page.goto(`/e/${playlist.editToken}`);
  await openUnpublishDialog(page);
  await page.getByRole("dialog").getByRole("button", { name: "Despublicar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Publicar de novo" })).toBeVisible({
    timeout: 20_000,
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Publicar de novo" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("Pausada · 2 faixas")).toBeVisible();
});
