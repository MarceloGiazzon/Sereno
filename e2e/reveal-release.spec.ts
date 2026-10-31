import { expect, test } from "@playwright/test";
import { removePlaylist, seedPlaylist, type SeededPlaylist } from "./helpers";

// A revelação com dias curtos e o momento da liberação (T64, R-13), em tempo real: o "dia" dura
// 60 s, então os passos chegam a poucos segundos um do outro. Sem `x-sereno-now`: o servidor usa o
// relógio de verdade, e a página também.

const NOTE = "Guardei esta para o fim da tarde quando a luz entra torta pela janela";
const MINUTE = 60_000;

let playlist: SeededPlaylist;
let releaseAt: number;

test.beforeAll(async () => {
  // A semeadura roda neste processo, que leu o `.env` (dias curtos desligados).
  process.env.ALLOW_SHORT_DAYS = "1";
  (await import("../src/server/env")).resetEnvForTests();

  // A faixa 1 chega no próximo minuto cheio que esteja a pelo menos 40 s (o horário é em minutos).
  releaseAt = Math.ceil((Date.now() + 40_000) / MINUTE) * MINUTE;
  const start = new Date(releaseAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  playlist = await seedPlaylist({
    title: "Liberação ao vivo",
    creatorName: "Ana",
    timezone: "UTC",
    releaseTime: `${pad(start.getUTCHours())}:${pad(start.getUTCMinutes())}`,
    startDate: start.toISOString().slice(0, 10),
    calendarMode: "fixed",
    dayLengthSeconds: 60,
    publish: true,
    tracks: [
      {
        url: "https://www.youtube.com/watch?v=Libera00001",
        title: "Tarde Torta",
        artist: "Um",
        note: NOTE,
      },
      {
        url: "https://www.youtube.com/watch?v=Libera00002",
        title: "Depois",
        artist: "Dois",
        note: "Uma outra mensagem com palavras bastantes aqui",
      },
    ],
  });
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test("os passos deslizam no ritmo deles, a barra acompanha o relógio e o bilhete assenta inteiro antes de a página mudar", async ({
  page,
}) => {
  test.setTimeout(180_000);
  // A primeira abertura no `next dev` compila a página e demora segundos; a barra mede a hora do
  // servidor ao hidratar (para nunca adiantar), e essa demora apareceria como atraso.
  await page.goto(`/p/${playlist.slug}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  // O cartão fechado não vira "em revelação" sozinho (D-004): a página abre com a janela já aberta.
  await page.waitForTimeout(Math.max(0, releaseAt - 60_000 + 1500 - Date.now()));
  await page.goto(`/p/${playlist.slug}`);
  const next = page.locator('section[aria-labelledby="next-title"]');
  const words = next.locator(".scramble__word");
  await expect(words.first()).toBeVisible();

  // A barra anda com o relógio: perto do progresso real (linear na janela de 60 s), sem ficar para trás.
  await page.waitForTimeout(3000);
  const { width, expected } = await page.evaluate((release) => {
    const bar = document.querySelector<HTMLElement>(
      'section[aria-labelledby="next-title"] .meter__bar',
    )!;
    const track = bar.parentElement!.getBoundingClientRect().width;
    return {
      width: bar.getBoundingClientRect().width / track,
      expected: (Date.now() - (release - 60_000)) / 60_000,
    };
  }, releaseAt);
  expect(Math.abs(width - expected), `barra ${width} vs ${expected}`).toBeLessThan(0.06);

  // Um passo novo desliza em bem menos que os 45 s de antes (metade do intervalo até o próximo).
  const durations = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const root = document.querySelector('section[aria-labelledby="next-title"] .scramble')!;
        const seen: number[] = [];
        const observer = new MutationObserver(() => {
          for (const node of root.querySelectorAll<HTMLElement>(".scramble__word.is-moving")) {
            const match = /transform (\d+)ms/.exec(node.style.transition);
            if (match) seen.push(Number(match[1]));
          }
          if (seen.length > 0) {
            observer.disconnect();
            resolve(seen);
          }
        });
        observer.observe(root, { subtree: true, attributes: true, attributeFilter: ["class"] });
        setTimeout(() => resolve(seen), 25_000);
      }),
  );
  expect(durations.length, "algum passo aconteceu").toBeGreaterThan(0);
  for (const ms of durations) {
    expect(ms).toBeGreaterThanOrEqual(400);
    expect(ms).toBeLessThan(15_000);
  }

  // Na liberação: o bilhete fica inteiro, na ordem certa, no próprio cartão "Próxima"…
  await expect(next.locator(".scramble.is-complete")).toBeVisible({
    timeout: releaseAt - Date.now() + 8000,
  });
  expect((await words.allTextContents()).join(" ")).toBe(NOTE);
  await expect(page.getByText("Mensagem completa.")).toBeAttached();
  await expect(page.getByText("Tarde Torta")).toHaveCount(0);

  // …e só depois a página passa à faixa liberada, com a 2 no cartão "Próxima".
  await expect(page.getByText("Tarde Torta").first()).toBeVisible({ timeout: 12_000 });
  await expect(next).toContainText("2");
  await expect(next.locator(".scramble.is-complete")).toHaveCount(0);
});
