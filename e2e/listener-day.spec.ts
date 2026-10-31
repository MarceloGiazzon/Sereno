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

// O dia do ouvinte (08-testes.md): no meio do dia 2, o cartão "Hoje" é a faixa 2, o "Amanhã" é a
// contagem regressiva da 3, e a lista conta 2 liberadas.

const TRACKS: SeedTrack[] = [
  {
    id: "DiaUm000001",
    title: "Primeiro Café",
    artist: "Banda Norte",
    note: "Comecei num domingo.",
  },
  {
    id: "DiaDois0002",
    title: "Rua Sem Pressa",
    artist: "Coletivo Marés",
    note: "Para ouvir caminhando, sem destino e sem olhar o relógio.",
  },
  {
    id: "DiaTres0003",
    title: "Último Trem",
    artist: "Lua de Julho",
    note: "Deixei esta para o fim porque ela fecha a semana inteira.",
  },
];

let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist(fixedPlaylist("Doze canções", TRACKS));
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test("no meio do dia 2: Hoje é a faixa 2, Amanhã é a contagem da 3, 2 liberadas", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(2, 12)));
  await page.goto(`/p/${playlist.slug}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Doze canções");
  await expect(page.getByText("Dia 2 de 3")).toBeVisible();

  // Hoje: a faixa 2, inteira.
  await expect(page.getByText("Hoje · faixa 2")).toBeVisible();
  await expect(page.locator("#today-title")).toHaveText("Rua Sem Pressa");
  await expect(page.getByText("Coletivo Marés").first()).toBeVisible();
  await expect(page.getByText(TRACKS[1]!.note).first()).toBeVisible();

  // Amanhã: só a contagem. A faixa 3 chega às 08:00 de 3/12, 20 h depois do relógio.
  await expect(page.getByText("Amanhã · faixa 3")).toBeVisible();
  await expect(page.getByText("Chega em")).toBeVisible();
  await expect(page.locator(".countdown")).toHaveText(/^20:00:0\d$/);

  // A lista.
  await expect(page.getByText("2 de 3 liberadas")).toBeVisible();

  // E a faixa 3 não está em lugar nenhum da página.
  const html = await page.content();
  for (const secret of [TRACKS[2]!.title, TRACKS[2]!.artist, TRACKS[2]!.id]) {
    expect(html, `vazou: ${secret}`).not.toContain(secret);
  }
});

test("depois da última liberação a playlist está completa", async ({ page, context }) => {
  await context.setExtraHTTPHeaders(clockAt(dec(3, 9)));
  await page.goto(`/p/${playlist.slug}`);

  await expect(page.getByText("3 de 3 liberadas")).toBeVisible();
  await expect(page.locator("#today-title")).toHaveText("Último Trem");
  await expect(page.getByText("Playlist completa. Todas as músicas chegaram.")).toBeVisible();
});
