import { expect, test, type Page } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

// A dobra da página do ouvinte (T83 a T85): no celular, a faixa do dia e o botão de abrir cabem na
// primeira tela, os lembretes vêm depois e a descrição só sai do cabeçalho a partir da segunda
// visita. Um bilhete de 600 caracteres ainda pode empurrar o botão para baixo da dobra: é esperado
// (o bilhete vem antes do botão) e não é testado.

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const SCREEN_HEIGHT = 844;

// Os limites mais cheios que a tela permite: descrição de 300 caracteres e bilhetes de ~280.
const DESCRIPTION =
  `Descricao-cheia ${"uma música por dia, sempre com um bilhete ao lado. ".repeat(6)}`.slice(
    0,
    300,
  );
const NOTE = "Para ouvir devagar, sem pressa e sem olhar o relógio. "
  .repeat(6)
  .slice(0, 280)
  .trim();
const TRACKS = [1, 2, 3].map((n) => ({
  id: `Dobra00000${n}`,
  title: `Faixa da Dobra ${n}`,
  artist: `Artista ${n}`,
  note: NOTE,
}));

let fixed: SeededPlaylist;
let present: SeededPlaylist;

test.beforeAll(async () => {
  fixed = await seedPlaylist({ ...fixedPlaylist("Dobra fixa", TRACKS), description: DESCRIPTION });
  present = await seedPlaylist({
    ...fixedPlaylist("Dobra presente", TRACKS),
    description: DESCRIPTION,
    calendarMode: "per_listener",
    releaseTime: "00:00",
  });
});
test.afterAll(async () => {
  for (const playlist of [fixed, present]) if (playlist) await removePlaylist(playlist);
});

test.use({ userAgent: IPHONE, hasTouch: true, isMobile: true });

const top = async (page: Page, selector: string) => {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, selector).not.toBeNull();
  return box!;
};

/** O que a primeira tela precisa mostrar depois da primeira visita. */
async function expectTodayFirst(page: Page) {
  await expect(page.locator("#today-title")).toBeVisible();
  // A medição é com o dedo: sem `pointer: coarse` os botões compactos medem outra coisa.
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);

  const open = await top(page, "[data-open]");
  expect(open.y + open.height, "o botão de abrir termina antes da dobra").toBeLessThan(
    SCREEN_HEIGHT,
  );
  const today = await top(page, "#today-title");
  const reminders = await top(page, "#reminders-title");
  expect(reminders.y, "os lembretes vêm depois da faixa do dia").toBeGreaterThan(today.y);

  // A descrição saiu do cabeçalho e está em "Sobre esta playlist".
  await expect(page.locator("#playlist-title").locator("xpath=..")).not.toContainText(
    "Descricao-cheia",
  );
  await expect(page.locator("#about-title").locator("xpath=..")).toContainText("Descricao-cheia");
}

test("fixo no dia 2: o botão de abrir cabe na primeira tela e a descrição vai para o fim", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(2, 12)));
  await page.goto(`/p/${fixed.slug}`);
  await expectTodayFirst(page);
});

test("fixo no dia 1: a descrição fica no cabeçalho", async ({ page, context }) => {
  await context.setExtraHTTPHeaders(clockAt(dec(1, 12)));
  await page.goto(`/p/${fixed.slug}`);
  await expect(page.locator("#today-title")).toBeVisible();
  await expect(page.locator("#playlist-title").locator("xpath=..")).toContainText(
    "Descricao-cheia",
  );
  await expect(page.locator("#about-title")).toHaveCount(0);
});

test("presente, depois de começar: as mesmas asserções do dia 2", async ({ page, context }) => {
  await context.setExtraHTTPHeaders(clockAt(dec(10, 15)));
  await page.goto(`/p/${present.slug}`);
  // Na tela "Começar" ainda é a primeira visita: a descrição está no cabeçalho.
  await expect(page.locator("#playlist-title").locator("xpath=..")).toContainText(
    "Descricao-cheia",
  );

  // O `next dev` hidrata tarde: só clica de novo enquanto o botão ainda estiver lá.
  const button = page.getByRole("button", { name: "Começar hoje" });
  await expect(async () => {
    if ((await button.count()) > 0) await button.click({ timeout: 2_000 });
    await expect(page.locator("#today-title")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 45_000 });

  await expectTodayFirst(page);
});

test("iPhone: o cartão de instalar aparece, “Agora não” o troca pela linha curta e isso persiste", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(dec(2, 12)));
  await page.goto(`/p/${fixed.slug}`);

  const reminders = page.locator('[aria-labelledby="reminders-title"]');
  const card = reminders.getByRole("note");
  const dismiss = reminders.getByRole("button", { name: "Agora não" });
  await expect(card).toBeVisible();
  await expect(card.locator("ol.steps li")).toHaveCount(3);

  // O `next dev` hidrata tarde: repete o toque enquanto o cartão ainda estiver na tela.
  await expect(async () => {
    if ((await dismiss.count()) > 0) await dismiss.click({ timeout: 2_000 });
    await expect(card).toHaveCount(0, { timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
  const line = reminders.getByText("Adicione à tela de início para receber avisos");
  await expect(line).toBeVisible();
  await expect(line).toBeFocused();

  await page.reload();
  await expect(line).toBeVisible();
  await expect(reminders.getByRole("note")).toHaveCount(0);
});
