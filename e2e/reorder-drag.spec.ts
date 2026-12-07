import { expect, test, type Page } from "@playwright/test";
import { clockAt, fixedPlaylist, seedPlaylist, type SeededPlaylist } from "./helpers";

// T61: reordenar arrastando a alça (mouse e toque), com os botões ↑ e ↓ como alternativa.

let playlist: SeededPlaylist;

// A hora é fixa bem antes da faixa 1 (2026-12-01): com o relógio real, depois dela as faixas já saíram,
// ficam travadas e a alça de arrastar some.
test.use({ extraHTTPHeaders: clockAt(Date.UTC(2026, 10, 20)) });

test.beforeEach(async () => {
  playlist = await seedPlaylist(
    fixedPlaylist("Arrastar", [
      { id: "Arrastar001", title: "Primeira", artist: "Ana", note: "Um bilhete aqui." },
      { id: "Arrastar002", title: "Segunda", artist: "Ana", note: "Um bilhete aqui." },
      { id: "Arrastar003", title: "Terceira", artist: "Ana", note: "Um bilhete aqui." },
    ]),
  );
});

const slots = (page: Page) => page.locator("[data-track-id]");
const titlesOnScreen = (page: Page) =>
  slots(page).evaluateAll((els) =>
    els.map((el) => el.querySelector(".day__title, .track-editor__day")?.textContent ?? ""),
  );

/**
 * O `next dev` hidrata depois do `load`: antes disso o clique e o arrasto não fazem nada. Na publicada
 * as faixas já começam recolhidas (T91), o que deixa as três na tela (o arrasto só alcança o que está
 * à vista); `compact = false` abre a primeira, para os botões ↑ e ↓.
 */
async function openEditor(page: Page, compact = true) {
  await page.goto(`/e/${playlist.editToken}`);
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await expect(slots(page)).toHaveCount(3);
  if (!compact) await page.locator("[data-track-id] .track-editor__open").first().click();
  await expect(page.locator("[data-drag-handle]")).toHaveCount(3);
}

async function serverOrder(page: Page): Promise<string[]> {
  const res = await page.request.get(`/api/edit/${playlist.editToken}`);
  const body = (await res.json()) as { tracks: { title: string }[] };
  return body.tracks.map((t) => t.title);
}

async function centerOf(page: Page, index: number, selector = "[data-drag-handle]") {
  const box = await slots(page).nth(index).locator(selector).first().boundingBox();
  if (!box) throw new Error(`sem caixa para ${selector} em ${index}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("arrastar com o mouse: a primeira desce para o fim e o servidor guarda", async ({ page }) => {
  await openEditor(page);
  await expect(slots(page)).toHaveCount(3);

  const from = await centerOf(page, 0);
  const lastBox = (await slots(page).nth(2).boundingBox())!;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 20, { steps: 4 });
  await page.mouse.move(from.x, lastBox.y + lastBox.height - 4, { steps: 10 });
  await expect(page.locator("[data-drop]")).toHaveCount(1); // a linha de onde ela cai
  await page.mouse.up();

  await expect
    .poll(() => serverOrder(page), { timeout: 30_000 })
    .toEqual(["Segunda", "Terceira", "Primeira"]);
  expect((await titlesOnScreen(page)).join("|")).toMatch(/Segunda.*\|.*Terceira.*\|.*Primeira/);
});

test("soltar no mesmo lugar não muda nada", async ({ page }) => {
  await openEditor(page);
  await expect(slots(page)).toHaveCount(3);
  const from = await centerOf(page, 1);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 6, { steps: 3 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect(await serverOrder(page)).toEqual(["Primeira", "Segunda", "Terceira"]);
});

test.describe("toque", () => {
  test.use({ hasTouch: true });

  test("arrastar com o dedo sobe a última para o começo", async ({ page }) => {
    await openEditor(page);
    await expect(slots(page)).toHaveCount(3);
    const from = await centerOf(page, 2);
    const firstBox = (await slots(page).nth(0).boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: from.x, y }],
      });
    await touch("touchStart", from.y);
    for (let i = 1; i <= 12; i++) {
      await touch("touchMove", from.y + ((firstBox.y + 4 - from.y) * i) / 12);
    }
    await touch("touchEnd", 0);

    await expect
      .poll(() => serverOrder(page), { timeout: 30_000 })
      .toEqual(["Terceira", "Primeira", "Segunda"]);
  });
});

test("os botões ↑ e ↓ da faixa aberta continuam", async ({ page }) => {
  await openEditor(page, false);
  await expect(page.getByRole("button", { name: "Mover para baixo" })).toBeEnabled();
  await page.getByRole("button", { name: "Mover para baixo" }).click();
  await expect
    .poll(() => serverOrder(page), { timeout: 30_000 })
    .toEqual(["Segunda", "Primeira", "Terceira"]);
  await page.getByRole("button", { name: "Mover para cima" }).click();
  await expect
    .poll(() => serverOrder(page), { timeout: 30_000 })
    .toEqual(["Primeira", "Segunda", "Terceira"]);
});
