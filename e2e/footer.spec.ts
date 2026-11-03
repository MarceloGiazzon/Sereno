import { expect, test, type Page } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

// O rodapé a 390×844 com o dedo (T92): no máximo duas linhas, até 160 px de altura, alvos de 44 px
// e a língua num seletor que troca sem recarregar a página.

let playlist: SeededPlaylist;
test.beforeAll(async () => {
  playlist = await seedPlaylist(
    fixedPlaylist("Rodapé", [
      { id: "Rodape00001", title: "Faixa", artist: "Ana", note: "Um bilhete qualquer aqui." },
    ]),
  );
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

const PAGES = [
  { name: "/", path: () => "/" },
  { name: "/privacidade", path: () => "/privacidade" },
  { name: "o ouvinte", path: () => `/p/${playlist.slug}` },
];

test.describe("celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  for (const locale of ["pt-BR", "es", "en"] as const) {
    for (const target of PAGES) {
      test(`${target.name} em ${locale}: até duas linhas, 160 px e alvos de 44 px`, async ({
        page,
        context,
      }) => {
        await context.setExtraHTTPHeaders(clockAt(dec(2, 12)));
        await context.addCookies([
          { name: "sereno_locale", value: locale, url: "http://127.0.0.1:3000" },
        ]);
        await page.goto(target.path());
        const footer = page.locator("footer.app-footer");
        await expect(footer.locator(".app-footer__locale select")).toBeVisible();
        expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);

        const box = (await footer.boundingBox())!;
        expect(box.height, "altura do rodapé").toBeLessThanOrEqual(160);

        // Todo alvo mede 44×44 ou mais (tolerância de 0,5).
        const targets = footer.locator("a, button, .app-footer__locale select");
        for (const element of await targets.all()) {
          if (!(await element.isVisible())) continue;
          const b = (await element.boundingBox())!;
          const label =
            (await element.textContent())?.trim() || (await element.getAttribute("title"));
          expect(b.width, `largura de ${label}`).toBeGreaterThanOrEqual(43.5);
          expect(b.height, `altura de ${label}`).toBeGreaterThanOrEqual(43.5);
        }

        // Em no máximo duas linhas: os alvos visíveis se agrupam em até dois topos (16 px de folga).
        const tops = await footer
          .locator("a, button, .app-footer__locale select")
          .evaluateAll((els) =>
            els
              .filter((el) => el.getClientRects().length > 0)
              .map((el) => el.getBoundingClientRect().top)
              .sort((a, b) => a - b),
          );
        const lines = tops.filter((top, i) => i === 0 || top - tops[i - 1]! > 16).length;
        expect(lines, "linhas do rodapé").toBeLessThanOrEqual(2);

        const size = await footer
          .locator(".app-footer__locale select")
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(size).toBeGreaterThanOrEqual(16);
      });
    }
  }

  test("escolher English troca a língua sem recarregar, grava o cookie e mantém o foco", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    const select = page.locator("footer.app-footer .app-footer__locale select");
    await expect(select).toBeVisible();
    await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1));

    // O `next dev` hidrata tarde: repete a escolha até o `<html lang>` mudar.
    await expect(async () => {
      await select.focus(); // o `selectOption` não move o foco: quem escolhe com o dedo já o tem
      await select.selectOption("en");
      await expect(page.locator("html")).toHaveAttribute("lang", "en", { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.locator("footer.app-footer")).toContainText("open source");
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(
      1,
    );
    expect((await context.cookies()).find((c) => c.name === "sereno_locale")?.value).toBe("en");
    await expect(select).toBeFocused();
    await expect(select).toHaveValue("en");
  });

  test("o tema percorre automático → claro → escuro → automático", async ({ page }) => {
    await page.goto("/");
    const toggle = page.locator("[data-theme-toggle]");
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme ?? "auto");
    await expect(toggle).toBeVisible();
    await expect(async () => {
      await toggle.click({ timeout: 2_000 });
      await expect.poll(theme, { timeout: 1_500 }).toBe("light");
    }).toPass({ timeout: 30_000 });
    await toggle.click();
    await expect.poll(theme).toBe("dark");
    await toggle.click();
    await expect.poll(theme).toBe("auto");
  });
});

test.describe("computador", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("com o mouse a 1280 px o rodapé fica numa linha, com o rótulo do tema à vista", async ({
    page,
  }: {
    page: Page;
  }) => {
    await page.goto("/");
    const footer = page.locator("footer.app-footer");
    await expect(footer.locator(".app-footer__locale select")).toBeVisible();
    await expect(footer.locator("[data-theme-toggle]")).toContainText("Tema automático");
    const tops = await footer
      .locator("a, button, .app-footer__locale select")
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(Math.max(...tops) - Math.min(...tops), "uma linha só").toBeLessThan(16);
  });
});
