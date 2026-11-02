import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
  type SeedTrack,
} from "./helpers";

// OBRIGATÓRIA (07-seguranca-anti-spoiler.md, "E2E"). Antes da liberação nada que revele a faixa
// pode sair do servidor, em nenhuma das portas: HTML bruto (com o payload RSC), a API, a rota do
// bilhete, o .ics, a imagem de compartilhamento e o encarte. Depois da liberação os dados DEVEM aparecer.

const TRACKS: SeedTrack[] = [
  {
    id: "Spoiler0001",
    title: "Aurora Guardada",
    artist: "Rio Abaixo",
    note: "Para o primeiro dia.",
  },
  {
    id: "Spoiler0002",
    title: "Maré Escondida",
    artist: "Faróis do Sul",
    note: "Zimbro violeta amanhece sobre os telhados vazios.",
  },
  {
    id: "Spoiler0003",
    title: "Vento Reservado",
    artist: "Casa de Vidro",
    note: "Jacarandá derramou pétalas nas escadarias antigas.",
  },
];
const [, second, third] = TRACKS as [SeedTrack, SeedTrack, SeedTrack];

/** O que não pode aparecer antes da hora: título, artista, ID e a frase do bilhete na ordem certa. */
const secretsOf = (track: SeedTrack) => [track.title, track.artist, track.id, track.note];
/** Palavras raras do bilhete (a faixa 3 ainda nem começou a se revelar: nenhuma pode sair). */
const wordsOf = (track: SeedTrack) =>
  track.note
    .replace(/[.,]/g, "")
    .split(" ")
    .filter((w) => w.length > 5);

let playlist: SeededPlaylist;

test.beforeAll(async () => {
  playlist = await seedPlaylist(fixedPlaylist("Sem spoiler", TRACKS));
});
test.afterAll(async () => {
  if (playlist) await removePlaylist(playlist);
});

/** Tudo o que um navegador pode baixar sobre a playlist, no relógio dado, como texto. */
type Door =
  "html" | "rsc" | "api" | "note2" | "note3" | "ics" | "og" | "booklet" | "bookletRsc" | "feed";
async function everyDoor(request: APIRequestContext, now: number): Promise<Record<Door, string>> {
  const headers = clockAt(now);
  // A imagem é binária: `latin1` lê byte a byte, sem inventar caracteres; o resto é UTF-8.
  const get = async (path: string, extra: Record<string, string> = {}, encoding?: "latin1") => {
    const response = await request.get(path, { headers: { ...headers, ...extra } });
    return `${response.status()}\n${(await response.body()).toString(encoding ?? "utf8")}`;
  };
  const slug = playlist.slug;
  return {
    html: await get(`/p/${slug}`),
    // O payload RSC puro, que é onde o vazamento costuma aparecer.
    rsc: await get(`/p/${slug}`, { RSC: "1" }),
    api: await get(`/api/p/${slug}`),
    note2: await get(`/api/p/${slug}/tracks/2/note`),
    note3: await get(`/api/p/${slug}/tracks/3/note`),
    ics: await get(`/p/${slug}/calendario.ics`),
    og: await get(`/p/${slug}/opengraph-image`, {}, "latin1"),
    // O encarte (T74): só as faixas que já chegaram.
    booklet: await get(`/p/${slug}/encarte`),
    bookletRsc: await get(`/p/${slug}/encarte`, { RSC: "1" }),
    // O feed Atom (T75): uma entrada por faixa liberada.
    feed: await get(`/p/${slug}/feed.xml`),
  };
}

test("antes da liberação da faixa 2 nada dela nem da 3 sai do servidor", async ({ request }) => {
  // 1/12 às 12:00: a faixa 1 já chegou; a 2 chega em 20 h e o bilhete dela já está se revelando.
  const doors = await everyDoor(request, dec(1, 12));

  expect(doors.html).toContain(TRACKS[0]!.title); // a porta funciona e a faixa 1 aparece
  expect(doors.booklet).toContain(TRACKS[0]!.title);
  expect(doors.feed).toContain(TRACKS[0]!.title);
  for (const [door, body] of Object.entries(doors)) {
    for (const secret of [...secretsOf(second), ...secretsOf(third), ...wordsOf(third)]) {
      expect(body, `${door} vazou: ${secret}`).not.toContain(secret);
    }
    // O bilhete da faixa 2 pode estar embaralhado, mas nunca na ordem certa.
    expect(body, `${door} trouxe o bilhete da faixa 2 inteiro`).not.toContain(second.note);
  }
});

test("a rota do bilhete da faixa 3 só diz que está fechada, e a da 2 não traz a ordem certa", async ({
  request,
}) => {
  const doors = await everyDoor(request, dec(1, 12));

  // Fechada, a rota só diz que ainda não é hora (e quando a revelação começa).
  expect(JSON.parse(doors.note3.slice(doors.note3.indexOf("\n") + 1))).toEqual({
    phase: "locked",
    revealStartAt: "2026-12-02T08:00:00.000Z",
  });
  const note2 = JSON.parse(doors.note2.slice(doors.note2.indexOf("\n") + 1)) as unknown;
  expect(JSON.stringify(note2)).not.toContain(second.note);
});

test("o .ics lista as faixas futuras sem dizer quais músicas são", async ({ request }) => {
  const doors = await everyDoor(request, dec(1, 12));
  expect(doors.ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(doors.ics).not.toContain("Maré");
});

test("depois da liberação os mesmos dados aparecem", async ({ request }) => {
  const doors = await everyDoor(request, dec(2, 12));

  for (const door of ["html", "rsc", "api", "feed"] as const) {
    expect(doors[door], door).toContain(second.title);
    expect(doors[door], door).toContain(second.id);
  }
  // O encarte é para ler: título e bilhete, sem links nem ids das plataformas.
  for (const door of ["booklet", "bookletRsc"] as const) {
    expect(doors[door], door).toContain(second.title);
    expect(doors[door], door).not.toContain(second.id);
  }
  expect(doors.html).toContain(second.note);
  expect(doors.booklet).toContain(second.note);
  // A faixa 3 continua fechada.
  for (const [door, body] of Object.entries(doors)) {
    for (const secret of [third.title, third.artist, third.id, third.note]) {
      expect(body, `${door} vazou: ${secret}`).not.toContain(secret);
    }
  }
});
