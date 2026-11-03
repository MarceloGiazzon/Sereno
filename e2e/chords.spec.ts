import { expect, test } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

let playlist: SeededPlaylist;
let trackId = "";

test.beforeAll(async ({ request }) => {
  playlist = await seedPlaylist(
    fixedPlaylist("Cifras", [
      { id: "Cifra000001", title: "Se fue la lluvia", artist: "Ana", note: "Um bilhete aqui." },
    ]),
  );
  const view = await (await request.get(`/api/edit/${playlist.editToken}`)).json();
  trackId = view.tracks[0].id;
  const body = "{comment: Verso 1}\n[C]Se fue la [G]lluvia\n[Am]por la ven[F]tana";
  const res = await request.patch(`/api/edit/${playlist.editToken}/tracks/${trackId}`, {
    data: { lyrics: { lang: "es", body: "Se fue la lluvia" }, chords: { body } },
  });
  expect(res.status()).toBe(200);
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test("a aba Cifra mostra os acordes sobre a letra e transpõe", async ({ page, context }) => {
  await context.setExtraHTTPHeaders(clockAt(dec(1, 12)));
  const chunks: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/_next/static/chunks/")) chunks.push(r.url());
  });
  await page.goto(`/p/${playlist.slug}`);
  await page.waitForLoadState("networkidle");
  const before = chunks.length;
  const tab = page.getByRole("tab", { name: "Cifra" });
  await expect(tab).toBeVisible();
  await expect(page.locator(".chords")).toHaveCount(0);

  await tab.click();
  await expect(page.locator(".chords__comment")).toHaveText("Verso 1");
  await expect(page.locator(".chords__chord").filter({ hasText: /^C$/ })).toBeVisible();
  await expect(page.locator(".chords__line").first()).toContainText("lluvia");
  expect(chunks.length).toBeGreaterThan(before); // o pedaço da biblioteca veio só agora

  const value = page.locator(".transpose__value");
  await expect(value).toHaveText("Tom original");
  await page.getByRole("button", { name: "Subir um semitom" }).click();
  await page.getByRole("button", { name: "Subir um semitom" }).click();
  await expect(value).toHaveText("+2 semitons");
  const chords = await page.locator(".chords__chord").allTextContents();
  expect(chords.map((c) => c.trim()).filter(Boolean)).toEqual(["D", "A", "Bm", "G"]);

  for (let i = 0; i < 10; i++) {
    const down = page.getByRole("button", { name: "Descer um semitom" });
    if (await down.isDisabled()) break;
    await down.click();
  }
  await expect(value).toHaveText("−6 semitons");
  await expect(page.getByRole("button", { name: "Descer um semitom" })).toBeDisabled();
  await page.getByRole("button", { name: "Tom original" }).click();
  await expect(value).toHaveText("Tom original");
});

test("ChordPro inválido mostra o texto puro", async ({ page, context, request }) => {
  const res = await request.patch(`/api/edit/${playlist.editToken}/tracks/${trackId}`, {
    data: { chords: { body: "[C]Se fue la [G lluvia" } },
  });
  expect(res.status()).toBe(200);
  await context.setExtraHTTPHeaders(clockAt(dec(1, 12)));
  await page.goto(`/p/${playlist.slug}`);
  await page.getByRole("tab", { name: "Cifra" }).click();
  await expect(page.locator(".lyrics").filter({ hasText: "[C]Se fue la [G lluvia" })).toBeVisible();
  await expect(page.locator(".transpose")).toHaveCount(0);
});

test("o criador escreve a cifra no editor e ela é salva; apagar o texto apaga a cifra", async ({
  page,
  request,
}) => {
  await page.goto(`/e/${playlist.editToken}`);
  // Na publicada as faixas começam recolhidas (T91): abre o dia 1.
  await page.locator("[data-track-id] .track-editor__open").first().click();
  await page.getByText("Letra, tradução e cifra").first().click();
  const field = page.getByLabel("Cifra (ChordPro)");
  await field.fill("[Em]Hola [B7]mundo");
  await expect(page.getByText("Alterações salvas")).toBeVisible();
  const saved = await (await request.get(`/api/edit/${playlist.editToken}`)).json();
  expect(saved.tracks[0].chords).toEqual({ body: "[Em]Hola [B7]mundo" });

  await field.fill("");
  await expect
    .poll(async () => {
      const view = await (await request.get(`/api/edit/${playlist.editToken}`)).json();
      return view.tracks[0].chords;
    })
    .toBeNull();
});
