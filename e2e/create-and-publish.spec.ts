import { expect, test } from "@playwright/test";
import { clockAt, dec, removePlaylist } from "./helpers";

// O caminho de quem cria (08-testes.md): /nova → título → link do YouTube → bilhete → publicar →
// abrir o link público. Os metadados do link vêm do oEmbed falso (`SERENO_FAKE_OEMBED=1`), que
// devolve "Faixa <id>" e "Artista <id>" sem sair para a rede.

const VIDEO = "Criar000001";
const NOTE = "Escrevi isto numa tarde de chuva, pensando em você.";

test("cria, escreve o bilhete, publica e abre a página pública", async ({ page, context }) => {
  let editToken = "";
  try {
    await page.goto("/nova");
    // O `next dev` hidrata tarde: um clique antes disso não faz nada, então repete até navegar.
    await expect(async () => {
      await page.getByRole("button", { name: "Começar" }).click({ timeout: 2_000 });
      await page.waitForURL(/\/e\/[\w-]+$/, { timeout: 5_000 });
    }).toPass({ timeout: 45_000 });
    editToken = new URL(page.url()).pathname.split("/").pop()!;

    // O cabeçalho do rascunho novo convida a criar e não pula enquanto se digita o título (T87).
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("Uma música por dia, do seu jeito");

    // Título.
    await page.getByLabel("Título").fill("Para a Bia");
    await expect(page.getByText("Rascunho salvo")).toBeVisible();
    await expect(heading).toHaveText("Uma música por dia, do seu jeito");

    // A primeira faixa: cola o link, e o título e o artista chegam do oEmbed.
    await page
      .getByPlaceholder("Cole um link do YouTube ou do Spotify")
      .fill(`https://www.youtube.com/watch?v=${VIDEO}`);
    await page.getByRole("button", { name: "Adicionar faixa" }).click();
    await expect(page.getByLabel("Música")).toHaveValue(`Faixa ${VIDEO}`, { timeout: 20_000 });
    await expect(page.getByLabel("Artista")).toHaveValue(`Artista ${VIDEO}`);

    // O bilhete da faixa 1.
    await page.getByLabel("Bilhete").first().fill(NOTE);
    await expect(page.getByText("Rascunho salvo")).toBeVisible();

    // Publicar: a barra de baixo abre a confirmação.
    await page.getByRole("button", { name: "Publicar" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading")).toHaveText("Publicar “Para a Bia”?");
    await dialog.getByRole("button", { name: "Publicar" }).click();

    // Publicada: a barra passa a oferecer o link da playlist.
    const open = page.getByRole("link", { name: "Abrir a playlist" });
    await expect(open).toBeVisible({ timeout: 20_000 });
    const publicUrl = await open.getAttribute("href");
    expect(publicUrl).toMatch(/\/p\/para-a-bia-[a-z0-9]+$/);
    expect(publicUrl).not.toContain(editToken);
    // Publicada, o cabeçalho passa a dizer o que ela é (T87).
    await expect(heading).toHaveText("Para a Bia");

    // A página pública, num dia em que a faixa 1 já chegou (a data de início é a de hoje no
    // servidor; o relógio de teste põe a página bem depois).
    await context.setExtraHTTPHeaders(clockAt(dec(20)));
    await page.goto(new URL(publicUrl!).pathname);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Para a Bia");
    await expect(page.locator("#today-title")).toHaveText(`Faixa ${VIDEO}`);
    await expect(page.getByText(NOTE).first()).toBeVisible();
  } finally {
    if (editToken) await removePlaylist({ slug: "", editToken });
  }
});
