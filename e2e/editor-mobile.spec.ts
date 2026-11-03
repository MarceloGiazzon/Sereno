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

  // Na publicada, "Sobre a playlist" e as faixas começam fechadas (T91): abre as duas.
  const about = page.getByRole("button", { name: "Sobre a playlist", exact: true });
  await expect(async () => {
    if ((await about.getAttribute("aria-expanded")) !== "true")
      await about.click({ timeout: 2_000 });
    await expect(page.locator("#pl-start")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await stacked("Primeira faixa", "Horário");

  await page.locator("[data-track-id] .track-editor__open").first().click();
  await stacked("Música", "Artista");
});

test("com o dedo, a barra de ações some enquanto um campo de texto tem foco (T89)", async ({
  page,
}) => {
  await page.goto(`/e/${playlist.editToken}`);
  // Sem `pointer: coarse` a regra não vale: a medição seria do aparelho errado.
  const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  test.skip(!coarse, "a emulação de toque não ligou `pointer: coarse`; vale conferir num aparelho");

  const bar = page.locator(".action-bar");
  await expect(bar).toBeVisible();

  await page.locator("#new-link").focus();
  await expect(bar).toBeHidden();
  await page.locator("#new-link").blur();
  await expect(bar).toBeVisible();

  // Um campo só de leitura (o do compartilhar) não abre teclado.
  await page.locator("#public-link").focus();
  await expect(bar).toBeVisible();
});

test("a publicada de 6 faixas cabe em 2 800 px de altura a 390 px (T91)", async ({ page }) => {
  await page.goto(`/e/${playlist.editToken}`);
  await expect(page.getByRole("button", { name: "Mais opções" })).toBeVisible();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThanOrEqual(2_800);
});

test("as seções abrem e fecham pelo teclado e o corpo continua montado (T91)", async ({ page }) => {
  await page.goto(`/e/${playlist.editToken}`);
  const toggle = page.getByRole("button", { name: "Tema", exact: true });
  const body = page.locator("#theme-body");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(body).toBeHidden();

  // O `next dev` hidrata tarde: repete até a seção abrir.
  await expect(async () => {
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
  await expect(body).toBeVisible();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(body).toHaveCount(1);
  await expect(body).toBeHidden();
});

test("um erro abre “Sobre a playlist” uma vez; digitar não a fecha e o foco fica no campo (T91, T102)", async ({
  page,
}) => {
  await page.goto(`/e/${playlist.editToken}`);
  const about = page.getByRole("button", { name: "Sobre a playlist" });
  await expect(about).toHaveAttribute("aria-expanded", "false");
  // O servidor recusa o título (um 409, que o editor mostra ao lado do campo).
  await page.route("**/api/edit/*", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    await route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "LOCKED", message: "Título recusado" } }),
    });
  });
  // O `next dev` hidrata tarde: repete o clique até a seção abrir.
  await expect(async () => {
    if ((await about.getAttribute("aria-expanded")) !== "true")
      await about.click({ timeout: 2_000 });
    await expect(page.locator("#pl-title")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.locator("#pl-title").fill("Outro título");
  // Fechar a seção tira o foco do campo e manda o título; a resposta recusada traz o erro e o erro
  // reabre a seção (uma vez).
  await about.click();
  await expect(page.getByText("Título recusado")).toBeVisible();
  await expect(about).toHaveAttribute("aria-expanded", "true");

  // A pessoa manda: pode recolher a seção com o erro ainda à vista (antes da T102 ela não fechava).
  await about.click();
  await expect(about).toHaveAttribute("aria-expanded", "false");
  await about.click();
  await expect(about).toHaveAttribute("aria-expanded", "true");

  // Digitar apaga o erro: a seção continua aberta e o campo, com o foco (o teclado do celular não fecha).
  await page.locator("#pl-title").click();
  await page.keyboard.type("abc");
  await expect(about).toHaveAttribute("aria-expanded", "true");
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("pl-title");
});

// --- Botões que esperam o servidor sem perder o foco (T103) ---

const draft = (title: string, count: number) => ({
  ...fixedPlaylist(
    title,
    Array.from({ length: count }, (_, i) => ({
      id: `Rascunho${String(i + 1).padStart(3, "0")}`,
      title: `Faixa ${i + 1}`,
      artist: `Artista ${i + 1}`,
      note: `Um bilhete qualquer da faixa ${i + 1}, com algumas palavras.`,
    })),
  ),
  publish: false,
});

test("adicionar faixas seguidas pelo Enter mantém o foco no campo de link (T103)", async ({
  page,
}) => {
  const seeded = await seedPlaylist(draft("Adicionar em sequência", 1));
  try {
    await page.goto(`/e/${seeded.editToken}`);
    const field = page.locator("#new-link");
    // O `next dev` hidrata tarde: o primeiro Enter pode cair antes e é repetido até valer.
    await expect(async () => {
      if (!(await page.getByText("Adicionar o dia 3").isVisible())) {
        await field.fill("https://www.youtube.com/watch?v=Primeira001");
        await page.keyboard.press("Enter");
      }
      await expect(page.getByText("Adicionar o dia 3")).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    // O campo não foi desabilitado durante o envio: o foco (e o teclado do celular) ficou nele.
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("new-link");

    await field.fill("https://www.youtube.com/watch?v=Segunda0002");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Adicionar o dia 4")).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("new-link");
  } finally {
    await removePlaylist(seeded);
  }
});

test("Esc não fecha o diálogo de publicar enquanto o envio espera (T103)", async ({ page }) => {
  const seeded = await seedPlaylist(draft("Publicar devagar", 2));
  try {
    await page.goto(`/e/${seeded.editToken}`);
    // Segura o POST de publicar por 1,5 s.
    await page.route("**/api/edit/*/publish", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.continue();
    });
    const dialog = page.getByRole("dialog");
    await expect(async () => {
      await page.getByRole("button", { name: "Publicar", exact: true }).first().click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });

    const confirm = dialog.getByRole("button", { name: /Publicar|Publicando/ });
    await confirm.click();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    // O botão continua com o foco (aria-disabled, não disabled) e o Esc não fecha o diálogo.
    await expect(confirm).toBeFocused();
    // Conta os fechamentos: o diálogo nem chega a fechar (o evento `cancel` é cancelado).
    await page.evaluate(() => {
      const element = document.querySelector("dialog[open]");
      (window as unknown as { closes: number }).closes = 0;
      element?.addEventListener("close", () => (window as unknown as { closes: number }).closes++);
    });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { closes: number }).closes)).toBe(0);
    // O envio termina e o diálogo fecha sozinho.
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.locator("#share-title")).toBeVisible();
  } finally {
    await removePlaylist(seeded);
  }
});
