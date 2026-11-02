import { expect, test } from "@playwright/test";
import { fixedPlaylist, removePlaylist, seedPlaylist, type SeededPlaylist } from "./helpers";

// O editor a 390×844 (T87 em diante): o cabeçalho diz o que a playlist é e as partes cabem no celular.

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist(
    fixedPlaylist(
      "Editor no celular",
      Array.from({ length: 6 }, (_, i) => ({
        id: `EditorCel${String(i + 1).padStart(2, "0")}`,
        title: `Faixa ${i + 1}`,
        artist: `Artista ${i + 1}`,
        note: `Um bilhete qualquer da faixa ${i + 1}, com algumas palavras.`,
      })),
    ),
  );
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test.use({ userAgent: IPHONE, hasTouch: true, isMobile: true });

test("publicada de 6 faixas: “Editar playlist”, o título e “Publicada · 6 faixas”", async ({
  page,
}) => {
  await page.goto(`/e/${playlist.editToken}`);
  const header = page.locator("main > header");
  await expect(header.locator(".eyebrow")).toHaveText("Editar playlist");
  await expect(header.getByRole("heading", { level: 1 })).toHaveText("Editor no celular");
  await expect(header.locator("p.muted")).toHaveText("Publicada · 6 faixas");
  await expect(page).toHaveTitle("Editar playlist · Sereno");
});

test("a 390 px, Artista fica abaixo de Música e Horário abaixo de Primeira faixa", async ({
  page,
}) => {
  await page.goto(`/e/${playlist.editToken}`);
  const box = async (label: string) => {
    const field = await page.getByLabel(label, { exact: true }).first().boundingBox();
    expect(field, label).not.toBeNull();
    return field!;
  };
  const stacked = async (above: string, below: string) => {
    const a = await box(above);
    const b = await box(below);
    expect(b.y, `${below} abaixo de ${above}`).toBeGreaterThanOrEqual(a.y + a.height);
    expect(Math.abs(b.x - a.x), `${below} alinhado com ${above}`).toBeLessThan(2);
  };

  await stacked("Primeira faixa", "Horário");

  // A primeira faixa editável abre sozinha; o idioma original e a tradução também empilham.
  await stacked("Música", "Artista");
});
