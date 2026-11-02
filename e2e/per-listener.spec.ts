import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { DAY, clockAt, removePlaylist, seedPlaylist, type SeededPlaylist } from "./helpers";

// Modo presente (08-testes.md): sem cookie a página só oferece "Começar"; ao clicar, o dia 1 passa
// a ser aquele momento; um dia depois chega a faixa 2. Cada ouvinte conta o seu tempo.

const NOW = Date.UTC(2026, 11, 10, 15, 0);
const TRACKS = [
  {
    title: "Aurora Guardada",
    artist: "Rio Abaixo",
    note: "Para o primeiro dia da nossa conversa.",
  },
  {
    title: "Maré Escondida",
    artist: "Faróis do Sul",
    note: "Esta chega amanhã, quando você já tiver dormido.",
  },
  {
    title: "Vento Reservado",
    artist: "Casa de Vidro",
    note: "A última fica para quando o assunto acabar.",
  },
];
const SECRETS = TRACKS.flatMap((track) => [track.title, track.artist, track.note]);

let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist({
    title: "Um presente para a Bia",
    creatorName: "Caio",
    timezone: "UTC",
    releaseTime: "00:00",
    startDate: "2026-12-01",
    calendarMode: "per_listener",
    dayLengthSeconds: 86_400,
    publish: true,
    tracks: TRACKS.map((track, i) => ({
      url: `https://www.youtube.com/watch?v=PerListen${i + 1}x`,
      ...track,
    })),
  });
});

test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

/** O HTML bruto, com o payload RSC: é onde um vazamento apareceria (07-seguranca-anti-spoiler.md). */
async function rawHtml(page: Page, now: number): Promise<string> {
  const response = await page.request.get(`/p/${playlist.slug}`, { headers: clockAt(now) });
  expect(response.ok()).toBe(true);
  return response.text();
}

function expectNoneOf(html: string, hidden: string[]) {
  for (const secret of hidden) expect(html, `vazou: ${secret}`).not.toContain(secret);
}

/**
 * Toca em "Começar hoje". O `next dev` hidrata tarde (um clique antes disso não faz nada) e compila
 * a página recarregada na primeira vez (o botão sai da tela, mas a faixa 1 demora): por isso só
 * clica de novo enquanto o botão ainda estiver lá.
 */
async function start(page: Page) {
  const button = page.getByRole("button", { name: "Começar hoje" });
  await expect(async () => {
    if ((await button.count()) > 0) await button.click({ timeout: 2_000 });
    await expect(page.locator("#today-title")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

const without = (...kept: number[]) =>
  TRACKS.filter((_, i) => !kept.includes(i)).flatMap((track) => [
    track.title,
    track.artist,
    track.note,
  ]);

test("sem cookie só há o botão Começar, e nenhuma faixa no HTML", async ({ page }) => {
  await page.context().setExtraHTTPHeaders(clockAt(NOW));
  await page.goto(`/p/${playlist.slug}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Um presente para a Bia");
  await expect(page.getByRole("button", { name: "Começar hoje" })).toBeVisible();
  await expect(page.locator("#today-title")).toHaveCount(0);
  await expect(page.locator(".days")).toHaveCount(0);

  expectNoneOf(await rawHtml(page, NOW), SECRETS);
});

test('enquanto o servidor responde, o botão diz "Começando…" e fica ocupado', async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(NOW));
  let held = 0;
  await page.route("**/api/p/*/start", async (route) => {
    held += 1;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  await page.goto(`/p/${playlist.slug}`);

  // O `next dev` hidrata tarde: clica de novo enquanto nenhum pedido tiver sido segurado.
  const idle = page.getByRole("button", { name: "Começar hoje" });
  await expect(async () => {
    if (held === 0) await idle.click({ timeout: 2_000 });
    expect(held).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });

  const busy = page.getByRole("button", { name: "Começando…" });
  await expect(busy).toBeDisabled();
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#today-title")).toBeVisible({ timeout: 45_000 });
});

test("ao começar aparece a faixa 1; um dia depois, a 2; a 3 continua escondida", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(NOW));
  await page.goto(`/p/${playlist.slug}`);
  await start(page);

  // O dia 1 é este momento.
  await expect(page.locator("#today-title")).toHaveText("Aurora Guardada");
  await expect(page.getByText("Hoje · faixa 1")).toBeVisible();
  await expect(page.getByText("Dia 1 de 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Começar hoje" })).toHaveCount(0);

  const cookie = (await context.cookies()).find((c) => c.name === `sereno_l_${playlist.slug}`);
  expect(cookie, "o cookie do ouvinte").toBeDefined();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

  const dayOne = await rawHtml(page, NOW);
  expect(dayOne).toContain("Aurora Guardada");
  expectNoneOf(dayOne, without(0));

  // Um dia e um minuto depois do clique.
  const later = NOW + DAY + 60_000;
  await context.setExtraHTTPHeaders(clockAt(later));
  await page.reload();

  await expect(page.locator("#today-title")).toHaveText("Maré Escondida");
  await expect(page.getByText("Hoje · faixa 2")).toBeVisible();
  await expect(page.getByText("Dia 2 de 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Começar hoje" })).toHaveCount(0);

  const dayTwo = await rawHtml(page, later);
  expect(dayTwo).toContain("Maré Escondida");
  expectNoneOf(dayTwo, without(0, 1));
});

test("outro ouvinte, mais tarde, começa do dia 1 sem ver o que o primeiro já abriu", async ({
  browser,
  baseURL,
}) => {
  const later = NOW + DAY + 60_000;
  const open = async (context: BrowserContext) => {
    const page = await context.newPage();
    await page.goto(`/p/${playlist.slug}`);
    return page;
  };
  const options = { baseURL, viewport: { width: 390, height: 844 }, locale: "pt-BR" };

  // O primeiro começou em NOW: no instante `later` já está no dia 2.
  const first = await browser.newContext({ ...options, extraHTTPHeaders: clockAt(NOW) });
  const firstPage = await open(first);
  await start(firstPage);
  await first.setExtraHTTPHeaders(clockAt(later));
  await firstPage.reload();
  await expect(firstPage.locator("#today-title")).toHaveText("Maré Escondida");

  // O segundo chega em `later`, sem cookie: começa agora, no dia 1.
  const second = await browser.newContext({ ...options, extraHTTPHeaders: clockAt(later) });
  const secondPage = await open(second);
  await expect(secondPage.getByRole("button", { name: "Começar hoje" })).toBeVisible();
  expectNoneOf(await rawHtml(secondPage, later), SECRETS);

  await start(secondPage);
  await expect(secondPage.locator("#today-title")).toHaveText("Aurora Guardada");
  await expect(secondPage.getByText("Dia 1 de 3")).toBeVisible();
  expectNoneOf(await rawHtml(secondPage, later), without(0));

  // E o primeiro continua no dia 2.
  await firstPage.reload();
  await expect(firstPage.locator("#today-title")).toHaveText("Maré Escondida");

  await first.close();
  await second.close();
});
