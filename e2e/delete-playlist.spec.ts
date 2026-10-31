import { expect, test } from "@playwright/test";
import { fixedPlaylist, seedPlaylist, type SeededPlaylist } from "./helpers";

// T56 (D-006): o criador apaga a playlist pelo editor, digitando o título.

const TITLE = "Para apagar";
let playlist: SeededPlaylist;

test.beforeEach(async () => {
  playlist = await seedPlaylist(
    fixedPlaylist(TITLE, [
      { id: "Apagar00001", title: "Faixa", artist: "Ana", note: "Um bilhete aqui." },
    ]),
  );
});

test("o título errado trava o botão; o certo apaga e leva à página inicial", async ({
  page,
  request,
}) => {
  await page.goto(`/e/${playlist.editToken}`);
  await page.getByRole("button", { name: "Apagar playlist" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Apagar para sempre" });
  await expect(confirm).toBeDisabled();

  await dialog.getByLabel(/Para confirmar, digite o título/).fill("para apagar");
  await expect(confirm).toBeDisabled(); // maiúsculas contam
  await dialog.getByLabel(/Para confirmar, digite o título/).fill(TITLE);
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page).toHaveURL(/\/$/);
  expect((await request.get(`/api/edit/${playlist.editToken}`)).status()).toBe(404);
  expect((await request.get(`/api/p/${playlist.slug}`)).status()).toBe(404);
  expect((await request.get(`/p/${playlist.slug}`)).status()).toBe(404);
});

test("cancelar não apaga nada", async ({ page, request }) => {
  await page.goto(`/e/${playlist.editToken}`);
  await page.getByRole("button", { name: "Apagar playlist" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect((await request.get(`/api/edit/${playlist.editToken}`)).status()).toBe(200);
  await request.delete(`/api/edit/${playlist.editToken}`); // limpeza
});

test("sai de 'Minhas playlists' deste aparelho", async ({ page }) => {
  await page.goto(`/e/${playlist.editToken}`);
  // O editor grava a playlist na lista assim que a abre (slug e título chegam do servidor).
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("sereno-mine") ?? ""))
    .toContain(playlist.editToken);
  await page.getByRole("button", { name: "Apagar playlist" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Para confirmar, digite o título/).fill(TITLE);
  await dialog.getByRole("button", { name: "Apagar para sempre" }).click();
  await expect(page).toHaveURL(/\/$/);
  const mine = await page.evaluate(() => localStorage.getItem("sereno-mine") ?? "");
  expect(mine).not.toContain(playlist.editToken);
});
