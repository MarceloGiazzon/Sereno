import { expect, test } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

// "Responder ao bilhete" (T78) no navegador: enquanto o servidor responde, o botão fica ocupado e
// com o foco, mais cliques e teclas não mandam de novo, e o campo não se edita (se a pessoa
// apagasse tudo, o botão focado viraria `disabled` de verdade e o foco cairia no <body>). Quando a
// resposta chega, o foco vai para a mensagem (D-022, item 7).

const ORIGIN = "http://127.0.0.1:3000";
const NOW = dec(1, 12); // a faixa 1 (08:00) já chegou

let playlist: SeededPlaylist;

test.beforeAll(async ({ request }) => {
  playlist = await seedPlaylist(
    fixedPlaylist("Respostas no navegador", [
      { id: "ReplyForm01", title: "Primeira", artist: "Ana", note: "Para o primeiro dia." },
      { id: "ReplyForm02", title: "Segunda", artist: "Ana", note: "Esta fica para amanhã." },
    ]),
  );
  // As respostas só se ligam pelo editor.
  const res = await request.patch(`${ORIGIN}/api/edit/${playlist.editToken}`, {
    data: { repliesEnabled: true },
  });
  expect(res.status()).toBe(200);
});

test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test("durante o envio: botão ocupado com o foco, um só pedido e o campo não se edita", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders(clockAt(NOW));
  const posts: string[] = [];
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/p/*/tracks/*/reply", async (route) => {
    posts.push(route.request().postData() ?? "");
    await held;
    await route.continue();
  });

  await page.goto(`/p/${playlist.slug}`);
  // O `next dev` hidrata tarde: um clique antes disso não faz nada.
  const open = page.getByRole("button", { name: "Responder ao bilhete" });
  const field = page.getByLabel("Sua resposta");
  await expect(async () => {
    if ((await open.count()) > 0) await open.click({ timeout: 2_000 });
    await expect(field).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 45_000 });

  await field.fill("Que bonito, obrigada!");
  const send = page.getByRole("button", { name: "Enviar resposta" });
  await send.click();

  const busy = page.getByRole("button", { name: "Enviando…" });
  await expect(busy).toHaveAttribute("aria-disabled", "true");
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(busy).toBeFocused();
  expect(await busy.evaluate((el) => (el as HTMLButtonElement).disabled)).toBe(false);

  // Mais cliques e teclas no botão ocupado não mandam de novo.
  await busy.click({ force: true });
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(field).toHaveJSProperty("readOnly", true);

  // Apagar tudo durante o envio não funciona: o botão focado continua `aria-disabled`, nunca `disabled`.
  await field.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await expect(field).toHaveValue("Que bonito, obrigada!");
  expect(await busy.evaluate((el) => (el as HTMLButtonElement).disabled)).toBe(false);
  expect(posts).toHaveLength(1);

  release();
  const done = page.getByRole("status").filter({ hasText: "Resposta enviada" });
  await expect(done).toBeVisible();
  await expect(done).toBeFocused();
  expect(posts).toHaveLength(1);
});
