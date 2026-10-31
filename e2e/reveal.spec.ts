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

// O bilhete que se organiza (08-testes.md): 12 h antes da faixa 3 ele está embaralhado, com algumas
// palavras já no lugar; depois da liberação aparece inteiro, na ordem certa.

const NOTE = "Esta canção ficou guardada para quando a semana inteira finalmente terminar.";
const TRACKS: SeedTrack[] = [
  { id: "Revela00001", title: "Primeira", artist: "Um", note: "Bem-vinda ao primeiro dia." },
  { id: "Revela00002", title: "Segunda", artist: "Dois", note: "Mais uma para o caminho." },
  { id: "Revela00003", title: "Terceira Aurora", artist: "Três", note: NOTE },
];

let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist(fixedPlaylist("Bilhetes", TRACKS));
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test("12 h antes da faixa 3 o bilhete está embaralhado, com palavras já no lugar", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(2, 20)));
  await page.goto(`/p/${playlist.slug}`);

  await expect(page.getByText("Amanhã · faixa 3")).toBeVisible();
  const words = page.locator(".scramble__word");
  const total = NOTE.split(" ").length;
  await expect(words).toHaveCount(total);

  const settled = await page.locator(".scramble__word.is-settled").count();
  expect(settled, "algumas palavras já se organizaram").toBeGreaterThan(0);
  expect(settled, "mas não todas").toBeLessThan(total);

  // Os leitores de tela recebem o progresso, não as palavras soltas.
  await expect(page.locator(".scramble")).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByText(/Mensagem em revelação, \d+%/)).toBeAttached();

  // Embaralhado de verdade: a frase na ordem certa não está na tela.
  expect((await words.allTextContents()).join(" ")).not.toBe(NOTE);
  expect(await page.content()).not.toContain(NOTE);
});

test("depois da liberação o bilhete aparece inteiro", async ({ page, context }) => {
  await context.setExtraHTTPHeaders(clockAt(dec(2, 20)));
  await page.goto(`/p/${playlist.slug}`);
  await expect(page.locator(".scramble")).toBeVisible();

  await context.setExtraHTTPHeaders(clockAt(dec(3, 9)));
  await page.reload();

  await expect(page.locator("#today-title")).toHaveText("Terceira Aurora");
  await expect(page.getByText(NOTE).first()).toBeVisible();
  await expect(page.locator(".scramble")).toHaveCount(0);
});
