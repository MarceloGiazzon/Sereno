import { expect, test } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

// Os botões de abrir a música (08-testes.md): o destino depende do aparelho, e "Copiar link" copia.

const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const VIDEO = "Abrir000001";
let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist(
    fixedPlaylist("Abrir", [
      { id: VIDEO, title: "Para Abrir", artist: "Alguém", note: "Um bilhete qualquer aqui." },
    ]),
  );
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

const firstButton = (page: import("@playwright/test").Page) => page.locator("[data-open]").first();

/** Um só botão de abrir à vista; os outros só depois de abrir “Outras opções” (T85). */
async function expectOneVisibleThenMore(page: import("@playwright/test").Page) {
  await expect(page.locator("[data-open]:visible")).toHaveCount(1);
  await page.getByText("Outras opções").click();
  expect(await page.locator("[data-open]:visible").count()).toBeGreaterThanOrEqual(2);
}

test.describe("Android", () => {
  test.use({ userAgent: ANDROID });

  test("o primeiro botão abre o app do YouTube por intent://", async ({ page, context }) => {
    await context.setExtraHTTPHeaders(clockAt(dec(1, 12)));
    await page.goto(`/p/${playlist.slug}`);

    await expect(firstButton(page)).toHaveAttribute("data-open", "youtube-app");
    await expect(firstButton(page)).toHaveAttribute("href", /^intent:\/\//);
    await expect(firstButton(page)).toHaveAttribute("href", new RegExp(VIDEO));
    await expectOneVisibleThenMore(page);
  });
});

test.describe("iPhone", () => {
  test.use({ userAgent: IPHONE });

  test("o primeiro botão abre o app do YouTube por youtube://", async ({ page, context }) => {
    await context.setExtraHTTPHeaders(clockAt(dec(1, 12)));
    await page.goto(`/p/${playlist.slug}`);

    await expect(firstButton(page)).toHaveAttribute("data-open", "youtube-app");
    await expect(firstButton(page)).toHaveAttribute("href", /^youtube:\/\//);
    await expect(firstButton(page)).toHaveAttribute("href", new RegExp(VIDEO));
    await expectOneVisibleThenMore(page);
  });
});

test.describe("computador", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("os botões são links https simples, e Copiar link copia o endereço", async ({
    page,
    context,
  }) => {
    await context.setExtraHTTPHeaders(clockAt(dec(1, 12)));
    await page.goto(`/p/${playlist.slug}`);

    await expect(firstButton(page)).toHaveAttribute("href", /^https:\/\/(www\.)?youtube\.com\//);

    await expectOneVisibleThenMore(page);
    const copy = page.getByRole("button", { name: "Copiar link" });
    // O `next dev` hidrata tarde: repete o clique até o rótulo mudar.
    await expect(async () => {
      await copy.click({ timeout: 2_000 });
      await expect(page.getByRole("button", { name: "Copiado" })).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 30_000 });

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^https:\/\/(www\.)?youtube\.com\/watch\?v=Abrir000001/);
  });
});
