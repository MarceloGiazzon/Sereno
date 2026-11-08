import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  clockAt,
  dec,
  fixedPlaylist,
  inviteOnlyWithGuest,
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

/** Só as letras, em minúsculas: o mesmo texto, seja o bilhete em palavras, seja em letras soltas. */
const lettersOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

test("a ordem do bilhete em revelação nunca sai certa, em nenhum instante da janela (D-032)", async ({
  request,
}) => {
  // A faixa 2 chega em 2/12 às 08:00 e o bilhete se revela nas 24 h antes. Do começo a 1 ms antes da liberação.
  const instants = [
    dec(1, 8, 1),
    dec(1, 12),
    dec(1, 20),
    dec(2, 6),
    dec(2, 7, 30),
    dec(2, 7, 59),
    dec(2, 8) - 1_000,
    dec(2, 8) - 1,
  ];
  const original = lettersOf(second.note);
  let sawScrambled = false;
  for (const now of instants) {
    const response = await request.get(`/api/p/${playlist.slug}/tracks/2/note`, {
      headers: clockAt(now),
    });
    expect(response.status(), new Date(now).toISOString()).toBe(200);
    const state = (await response.json()) as {
      phase: string;
      reveal?: { tokens: { id: string; t: string; settled: boolean }[]; settled: number };
    };
    expect(state.phase, new Date(now).toISOString()).toBe("revealing");
    const tokens = state.reveal?.tokens ?? [];
    if (tokens.length === 0) continue; // este bilhete não se embaralha: só aparece na liberação
    sawScrambled = true;
    const shown = tokens.map((token) => token.t).join("");
    // São as mesmas peças do bilhete (a rota não inventa nem esconde nada)...
    expect([...lettersOf(shown)].sort().join(""), new Date(now).toISOString()).toBe(
      [...original].sort().join(""),
    );
    // ...mas nunca na ordem certa, nem com tudo assentado, até o último milissegundo.
    expect(lettersOf(shown), `na ordem certa em ${new Date(now).toISOString()}`).not.toBe(original);
    expect(
      tokens.filter((token) => token.settled).length,
      `tudo assentado em ${new Date(now).toISOString()}`,
    ).toBeLessThan(tokens.length);
  }
  expect(sawScrambled).toBe(true); // o teste não pode passar à toa por falta de bilhete embaralhado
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

// --- Playlist só para convidados (M9, T127) ---------------------------------------------------------------------
// Sem um convite resgatado, nenhuma porta entrega nada da playlist, nem o título. Com o convite, a playlist abre como
// qualquer outra (as faixas futuras continuam fechadas), mas as meta tags e a imagem continuam genéricas.

const PRIVATE_TITLE = "Para a Ana, trinta anos";
const PRIVATE_TRACKS: SeedTrack[] = [
  {
    id: "Privada0001",
    title: "Primeira Reservada",
    artist: "Banda Discreta",
    note: "Quando eu te vi pela primeira vez.",
  },
  {
    id: "Privada0002",
    title: "Segunda Reservada",
    artist: "Coral Particular",
    note: "Meu abraço guardado numa tarde de domingo.",
  },
  {
    id: "Privada0003",
    title: "Terceira Reservada",
    artist: "Duo Escondido",
    note: "Cartas antigas dentro da caixa azul.",
  },
];

/** Tudo o que um navegador pode baixar de uma playlist, no relógio dado, com os cookies dados. */
async function doorsOf(request: APIRequestContext, slug: string, now: number, cookie?: string) {
  const headers = { ...clockAt(now), ...(cookie ? { cookie } : {}) };
  // A imagem é binária: `latin1` lê byte a byte, sem inventar caracteres; o resto é UTF-8.
  const get = async (path: string, extra: Record<string, string> = {}, encoding?: "latin1") => {
    const response = await request.get(path, { headers: { ...headers, ...extra } });
    return {
      status: response.status(),
      body: (await response.body()).toString(encoding ?? "utf8"),
    };
  };
  return {
    html: await get(`/p/${slug}`),
    rsc: await get(`/p/${slug}`, { RSC: "1" }),
    api: await get(`/api/p/${slug}`),
    note2: await get(`/api/p/${slug}/tracks/2/note`),
    ics: await get(`/p/${slug}/calendario.ics`),
    og: await get(`/p/${slug}/opengraph-image`, {}, "latin1"),
    booklet: await get(`/p/${slug}/encarte`),
    bookletRsc: await get(`/p/${slug}/encarte`, { RSC: "1" }),
    feed: await get(`/p/${slug}/feed.xml`),
  };
}

test.describe("playlist só para convidados", () => {
  let inviteOnly: SeededPlaylist;
  let claimToken: string;

  test.beforeAll(async () => {
    inviteOnly = await seedPlaylist(fixedPlaylist(PRIVATE_TITLE, PRIVATE_TRACKS));
    claimToken = await inviteOnlyWithGuest(inviteOnly);
  });
  test.afterAll(async () => {
    if (inviteOnly) await removePlaylist(inviteOnly);
  });

  const everything = [
    PRIVATE_TITLE,
    "Ana",
    ...PRIVATE_TRACKS.flatMap((track) => [track.title, track.artist, track.id, track.note]),
  ];

  test("sem convite nenhuma porta entrega nada, nem o título", async ({ request }) => {
    // 2/12 ao meio-dia: a faixa 2 já chegou, e é a pior hora para vazar.
    const doors = await doorsOf(request, inviteOnly.slug, dec(2, 12));
    for (const [door, { body }] of Object.entries(doors)) {
      for (const secret of everything) {
        expect(body, `${door} vazou: ${secret}`).not.toContain(secret);
      }
    }
    // A página diz o que é; a API e o resto negam.
    expect(doors.html.body).toContain("Esta playlist é só para convidados.");
    expect(doors.api.status).toBe(403);
    expect(doors.note2.status).toBe(403);
    for (const door of ["ics", "feed"] as const) expect(doors[door].status, door).toBe(404);
    expect(doors.og.status).toBe(200); // a imagem genérica, só com a marca
  });

  test("um cookie de convite que ninguém resgatou não abre nada", async ({ request }) => {
    const doors = await doorsOf(
      request,
      inviteOnly.slug,
      dec(2, 12),
      `sereno_i_${inviteOnly.slug}=${"a".repeat(24)}`,
    );
    expect(doors.api.status).toBe(403);
    for (const [door, { body }] of Object.entries(doors)) {
      for (const secret of everything)
        expect(body, `${door} vazou: ${secret}`).not.toContain(secret);
    }
  });

  test("com o convite a playlist abre, as faixas futuras seguem fechadas e as meta tags são genéricas", async ({
    request,
  }) => {
    const cookie = `sereno_i_${inviteOnly.slug}=${claimToken}`;
    const doors = await doorsOf(request, inviteOnly.slug, dec(2, 12), cookie);
    const [, second, third] = PRIVATE_TRACKS as [SeedTrack, SeedTrack, SeedTrack];

    for (const door of ["html", "api", "booklet"] as const) {
      expect(doors[door].status, door).toBe(200);
      expect(doors[door].body, door).toContain(second.title);
    }
    expect(doors.html.body).toContain(PRIVATE_TITLE); // o título está na tela de quem foi convidado
    for (const [door, { body }] of Object.entries(doors)) {
      for (const secret of [third.title, third.artist, third.id, third.note]) {
        expect(body, `${door} vazou a faixa 3: ${secret}`).not.toContain(secret);
      }
    }
    // O <title> e as meta tags nunca levam o título de uma playlist só para convidados (um link encaminhado).
    const head = doors.html.body.slice(0, doors.html.body.indexOf("</head>"));
    expect(head).toContain("<title>Uma playlist no Sereno</title>");
    expect(head).toContain('<meta property="og:title" content="Uma playlist no Sereno"/>');
    expect(head).not.toContain(PRIVATE_TITLE);
    // O leitor de feed não leva cookie e o feed não existe (D15), nem com o convite no pedido.
    expect(doors.feed.status).toBe(404);
  });

  test("no navegador: sem convite a mensagem; com o cookie do convite, a playlist", async ({
    browser,
  }) => {
    const anonymous = await browser.newContext({ extraHTTPHeaders: clockAt(dec(2, 12)) });
    const guest = await browser.newContext({ extraHTTPHeaders: clockAt(dec(2, 12)) });
    try {
      const closed = await anonymous.newPage();
      await closed.goto(`/p/${inviteOnly.slug}`);
      await expect(closed.getByRole("heading", { level: 1 })).toHaveText(
        "Esta playlist é só para convidados.",
      );
      await expect(closed.locator("body")).not.toContainText(PRIVATE_TITLE);
      expect(await closed.title()).toBe("Uma playlist no Sereno");

      await guest.addCookies([
        {
          name: `sereno_i_${inviteOnly.slug}`,
          value: claimToken,
          domain: "127.0.0.1",
          path: "/",
        },
      ]);
      const open = await guest.newPage();
      await open.goto(`/p/${inviteOnly.slug}`);
      await expect(open.getByRole("heading", { level: 1 })).toHaveText(PRIVATE_TITLE, {
        timeout: 30_000,
      });
      await expect(open.locator("#today-title")).toHaveText("Segunda Reservada");
      expect(await open.title()).toBe("Uma playlist no Sereno");
    } finally {
      await anonymous.close();
      await guest.close();
    }
  });
});
