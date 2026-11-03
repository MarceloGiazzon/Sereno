import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { ALLOW, MIN_FIELD_FONT, MIN_TARGET, WIDTH, audit, type Failure } from "./mobile-audit";
import { clockAt, dec, removePlaylist, seedPlaylist, type SeededPlaylist } from "./helpers";

// A guarda do celular (T93): cada tela, a 390 px com o dedo (`pointer: coarse`), sem rolagem lateral,
// com campos de 16 px ou mais e alvos de 44×44 ou mais, no claro e no escuro e, em cinco telas, nas
// outras duas línguas. Mede a marcação final: o que falhar aqui é um defeito (ou uma exceção
// justificada em `ALLOW`). As capturas vão para o relatório e não são comparadas.

test.use({
  viewport: { width: WIDTH, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ORIGIN = "http://127.0.0.1:3000";

const LYRICS = "Se fue la lluvia\ny el cielo se abrió";
const track = (n: number) => ({
  url: `https://www.youtube.com/watch?v=Celular000${n}`,
  altUrl: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
  title: `Faixa do Celular ${n}`,
  artist: `Artista ${n}`,
  note: `Um bilhete de teste para a faixa ${n}, com palavras suficientes para embaralhar.`,
  lyrics: { lang: "es", body: LYRICS },
  translation: { lang: "pt-BR", body: "Foi-se a chuva\ne o céu se abriu" },
  chords: "[Em]Se fue la [B7]lluvia\n[Em]y el cielo se a[B7]brió",
});
const playlistFile = (title: string, over: Record<string, unknown> = {}) => ({
  title,
  description: "Uma música por dia, sempre com um bilhete ao lado.",
  creatorName: "Ana",
  timezone: "UTC",
  releaseTime: "08:00",
  startDate: "2026-12-01",
  calendarMode: "fixed",
  dayLengthSeconds: 86_400,
  theme: "synthwave",
  publish: true,
  tracks: [track(1), track(2), track(3)],
  ...over,
});

let fixed: SeededPlaylist;
let present: SeededPlaylist;

test.beforeAll(async ({ request }) => {
  fixed = await seedPlaylist(playlistFile("Celular fixo"));
  present = await seedPlaylist(
    playlistFile("Celular presente", { calendarMode: "per_listener", releaseTime: "00:00" }),
  );
  // Respostas ligadas na playlist fixa (a chave só existe pelo editor).
  const res = await request.patch(`${ORIGIN}/api/edit/${fixed.editToken}`, {
    data: { repliesEnabled: true },
  });
  expect(res.status()).toBe(200);
});
test.afterAll(async () => {
  for (const playlist of [fixed, present]) if (playlist) await removePlaylist(playlist);
});

interface State {
  name: string;
  /** Também em es e en (só no claro). */
  locales?: boolean;
  ua?: string;
  /** O relógio da página; sem ele, o de verdade. */
  now?: number;
  path: () => string;
  /** O que fazer depois de abrir: cookie de ouvinte, diálogos, seções abertas. */
  prepare?: (page: Page) => Promise<void>;
  /** Faz de novo o que a troca de língua desfaz (o que `prepare` abriu). */
  reopen?: (page: Page) => Promise<void>;
}

/** O `next dev` hidrata tarde: um clique antes disso não faz nada; repete até o efeito aparecer. */
async function until(check: () => Promise<boolean>, act: () => Promise<void>) {
  await expect(async () => {
    if (!(await check())) await act();
    expect(await check()).toBe(true);
  }).toPass({ timeout: 30_000 });
}

async function openEditorSections(page: Page) {
  const toggles = page.locator(".section-toggle");
  await expect(toggles.first()).toBeVisible();
  for (const toggle of await toggles.all()) {
    await until(
      async () => (await toggle.getAttribute("aria-expanded")) === "true",
      () => toggle.click({ timeout: 2_000 }),
    );
  }
  const trackOpen = page.locator("[data-track-id] .track-editor__open").first();
  if ((await trackOpen.count()) > 0) {
    await trackOpen.click();
    const lyrics = page.locator(".disclosure--field > summary").first();
    await lyrics.click();
  }
}

const STATES: State[] = [
  {
    name: "/ com Minhas playlists",
    locales: true,
    path: () => "/",
    prepare: async (page) => {
      await expect(page.getByRole("link", { name: /Celular fixo/ })).toBeVisible();
    },
  },
  { name: "/nova", locales: true, path: () => "/nova" },
  { name: "/privacidade", path: () => "/privacidade" },
  { name: "ouvinte fixo antes da primeira faixa", now: dec(1, 0), path: () => `/p/${fixed.slug}` },
  { name: "ouvinte fixo no dia 2", locales: true, now: dec(2, 12), path: () => `/p/${fixed.slug}` },
  {
    name: "ouvinte fixo no dia 2, com a resposta aberta",
    now: dec(2, 12),
    path: () => `/p/${fixed.slug}`,
    prepare: async (page) => {
      const button = page.locator("button", { hasText: "Responder ao bilhete" });
      await until(
        async () => (await page.locator("textarea").count()) > 0,
        () => button.click({ timeout: 2_000 }),
      );
    },
  },
  {
    name: "ouvinte fixo no dia 2, com o diálogo Denunciar",
    now: dec(2, 12),
    path: () => `/p/${fixed.slug}`,
    prepare: async (page) => {
      const open = page.locator(".app-footer__controls > button").first();
      await until(
        async () => (await page.locator("dialog[open]").count()) > 0,
        () => open.click({ timeout: 2_000 }),
      );
    },
  },
  {
    name: "ouvinte fixo no dia 2 (iPhone)",
    ua: IPHONE,
    now: dec(2, 12),
    path: () => `/p/${fixed.slug}`,
  },
  { name: "ouvinte presente sem cookie", now: dec(10, 15), path: () => `/p/${present.slug}` },
  {
    name: "ouvinte presente, começado",
    now: dec(10, 15),
    path: () => `/p/${present.slug}`,
    prepare: async (page) => {
      const response = await page.request.post(`${ORIGIN}/api/p/${present.slug}/start`, {
        headers: { ...clockAt(dec(10, 15)), origin: ORIGIN },
      });
      expect(response.ok()).toBe(true);
      await page.goto(`/p/${present.slug}`);
      await expect(page.locator("#today-title")).toBeVisible();
    },
  },
  {
    name: "encarte no dia 2",
    locales: true,
    now: dec(2, 12),
    path: () => `/p/${fixed.slug}/encarte`,
  },
  {
    name: "editor com as seções abertas",
    locales: true,
    path: () => `/e/${fixed.editToken}`,
    prepare: openEditorSections,
    reopen: openEditorSections,
  },
  { name: "prévia", path: () => `/e/${fixed.editToken}/previa` },
];

const usedAllow = new Set<number>();
const allowed = (state: string, failure: Failure) => {
  const index = ALLOW.findIndex(
    (entry) => entry.state === state && failure.element.includes(entry.target),
  );
  if (index < 0) return false;
  usedAllow.add(index);
  return true;
};

/** Mede a página de agora e devolve o que falhou, já com o estado, a língua e o esquema. */
async function measure(
  page: Page,
  state: string,
  locale: string,
  scheme: string,
): Promise<string[]> {
  const result = await page.evaluate(audit, {
    width: WIDTH,
    minTarget: MIN_TARGET,
    minFont: MIN_FIELD_FONT,
  });
  // Medir o ponteiro errado dá resultados que não valem nada: a primeira conferência é esta.
  expect(
    result.pointerCoarse,
    "mede o ponteiro errado: `pointer: coarse` está desligado (falta hasTouch?)",
  ).toBe(true);
  expect(result.innerWidth, "mede a largura errada").toBe(WIDTH);
  return result.failures
    .filter((failure) => !allowed(state, failure))
    .map((f) => `[${state} · ${locale} · ${scheme}] ${f.kind}: ${f.element} (${f.detail})`);
}

async function attachShot(page: Page, info: TestInfo, state: string, scheme: string) {
  await info.attach(`${state} · ${scheme}`, {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(800);
}

for (const state of STATES) {
  test.describe(state.name, () => {
    if (state.ua) test.use({ userAgent: state.ua });

    test("sem rolagem lateral, campos de 16 px e alvos de 44 px", async ({
      page,
      context,
    }, info) => {
      if (state.now) await context.setExtraHTTPHeaders(clockAt(state.now));
      if (state.name.startsWith("/ ")) {
        await page.addInitScript(
          ([key, token]) => {
            localStorage.setItem(
              key!,
              JSON.stringify([
                {
                  title: "Celular fixo",
                  slug: "",
                  editUrl: `/e/${token}`,
                  published: true,
                  updatedAt: new Date().toISOString(),
                },
              ]),
            );
          },
          ["sereno-mine", fixed.editToken],
        );
      }
      const failures: string[] = [];

      await page.goto(state.path());
      await settle(page);
      await state.prepare?.(page);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        failures.push(...(await measure(page, state.name, "pt-BR", scheme)));
        await attachShot(page, info, state.name, scheme);
      }

      if (state.locales) {
        await page.emulateMedia({ colorScheme: "light" });
        for (const locale of ["es", "en"]) {
          await context.addCookies([{ name: "sereno_locale", value: locale, url: ORIGIN }]);
          await page.goto(state.path());
          await settle(page);
          await state.reopen?.(page);
          failures.push(...(await measure(page, state.name, locale, "light")));
        }
      }

      expect(failures.join("\n") || "nenhuma falha").toBe("nenhuma falha");
    });
  });
}

test.describe("a lista de exceções", () => {
  test("toda entrada de ALLOW foi usada, tem motivo e são no máximo 3", () => {
    expect(ALLOW.length).toBeLessThanOrEqual(3);
    for (const entry of ALLOW) expect(entry.reason.length).toBeGreaterThan(10);
    ALLOW.forEach((entry, index) =>
      expect(usedAllow.has(index), `sem uso: ${entry.state} / ${entry.target}`).toBe(true),
    );
  });
});
