import { expect, test } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
  type SeedTrack,
} from "./helpers";

// T58 (D-003, D-019): bilhete com menos de 4 palavras se embaralha por letras; curto demais só aparece
// na liberação.

const TRACKS: SeedTrack[] = [
  { id: "Letras00001", title: "Primeira", artist: "Um", note: "Bem-vinda ao primeiro dia." },
  { id: "Letras00002", title: "Segunda", artist: "Dois", note: "Boa noite" },
  { id: "Letras00003", title: "Terceira", artist: "Três", note: "Oi" },
];

let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist(fixedPlaylist("Letras", TRACKS));
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test("12 h antes da faixa 2 as letras do bilhete estão trocadas, em duas palavras", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(1, 20)));
  await page.goto(`/p/${playlist.slug}`);
  await expect(page.getByText("Amanhã · faixa 2")).toBeVisible();

  // 8 letras ("Boa" e "noite"), agrupadas em 2 palavras de 3 e 5.
  await expect(page.locator(".scramble__word")).toHaveCount(8);
  const groups = page.locator(".scramble__letters");
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0).locator(".scramble__word")).toHaveCount(3);
  await expect(groups.nth(1).locator(".scramble__word")).toHaveCount(5);

  // As mesmas letras, mas não na ordem do bilhete; e o texto não está no HTML.
  const shown = (await page.locator(".scramble__word").allTextContents()).join("");
  expect([...shown].sort().join("")).toBe([..."Boanoite"].sort().join(""));
  expect(shown).not.toBe("Boanoite");
  const html = await page.content();
  expect(html).not.toContain("Boa noite");
  expect(html).not.toContain("Boanoite");
});

test("bilhete curto demais não aparece na revelação, só na liberação", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(2, 20)));
  await page.goto(`/p/${playlist.slug}`);
  await expect(page.getByText("Amanhã · faixa 3")).toBeVisible();
  await expect(page.locator(".scramble")).toHaveCount(0);
  expect(await page.content()).not.toContain(">Oi<");

  await context.setExtraHTTPHeaders(clockAt(dec(3, 9)));
  await page.reload();
  await expect(page.locator("#today-title")).toHaveText("Terceira");
  await expect(page.getByText("Oi", { exact: true })).toBeVisible();
});

test("a mesma página, mais tarde na janela, assenta mais letras e nunca todas", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(1, 20)));
  await page.goto(`/p/${playlist.slug}`);
  await expect(page.locator(".scramble__word")).toHaveCount(8);
  const early = await page.locator(".scramble__word.is-settled").count();

  await context.setExtraHTTPHeaders(clockAt(dec(1, 23) + 59 * 60_000));
  await page.reload();
  const late = await page.locator(".scramble__word.is-settled").count();
  expect(late).toBeGreaterThanOrEqual(early);
  expect(late).toBeLessThanOrEqual(6); // antes da liberação, no máximo n − 2
});
