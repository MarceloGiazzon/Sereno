import { expect, test } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

// O calendário (08-testes.md): tipo certo, um evento por faixa que ainda não chegou, na hora certa.

let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist(
    fixedPlaylist(
      "Calendário",
      [1, 2, 3, 4].map((n) => ({
        id: `Calendar00${n}`,
        title: `Faixa ${n}`,
        artist: `Artista ${n}`,
        note: `Bilhete número ${n} para ler no dia.`,
      })),
    ),
  );
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

test("devolve text/calendar com um evento por faixa futura", async ({ request }) => {
  // 2/12 às 12:00: as faixas 1 e 2 já chegaram; faltam a 3 e a 4.
  const response = await request.get(`/p/${playlist.slug}/calendario.ics`, {
    headers: clockAt(dec(2, 12)),
  });

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("text/calendar; charset=utf-8");
  expect(response.headers()["content-disposition"]).toContain(`sereno-${playlist.slug}.ics`);

  const ics = (await response.text()).replace(/\r\n[ \t]/g, ""); // desfaz as linhas dobradas
  expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
  expect(ics).toMatch(/END:VCALENDAR\r\n$/);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(ics).toContain("DTSTART:20261203T080000Z");
  expect(ics).toContain("DTSTART:20261204T080000Z");
  expect(ics).not.toContain("DTSTART:20261202T080000Z");
  expect(ics).toContain(`UID:${playlist.slug}-3@sereno`);
  expect(ics).toContain(`/p/${playlist.slug}`);
  // O evento só diz que chegou uma música: nada de título ou artista.
  expect(ics).not.toContain("Artista");
  expect(ics).not.toContain("Calendar00");
});

test("no fim da playlist o calendário fica sem eventos", async ({ request }) => {
  const response = await request.get(`/p/${playlist.slug}/calendario.ics`, {
    headers: clockAt(dec(10)),
  });
  expect(response.status()).toBe(200);
  expect(await response.text()).not.toContain("BEGIN:VEVENT");
});
