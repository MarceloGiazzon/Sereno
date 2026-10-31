import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { seededRandom } from "@/core/random";
import { prepareNote } from "@/core/reveal";
import { createT } from "@/i18n";
import type { Playlist, Track, TrackNote, TrackText } from "@/server/db/schema";
import { toListenerView } from "@/server/views/listener";
import { ListenerScreen } from "@/components/listener/ListenerScreen";

// O `StartButton` usa o roteador do app, que não existe fora do Next.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const t = createT("pt-BR");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 1); // a faixa 1 é liberada em 2026-12-01T00:00Z (fuso UTC, 00:00)

const playlist = (over: Partial<Playlist> = {}): Playlist => ({
  id: "PLAYLIST_UUID_SEGREDO",
  slug: "doze-cancoes-k7qx9m2p",
  editTokenHash: "EDIT_TOKEN_HASH_SEGREDO",
  title: "Doze canções",
  description: "Uma música por dia",
  creatorName: "Ana",
  timezone: "UTC",
  releaseTime: "00:00",
  startDate: "2026-12-01",
  calendarMode: "fixed",
  dayLengthSeconds: 86_400,
  status: "published",
  publishedAt: new Date("2026-11-20T00:00:00Z"),
  removedAt: null,
  createdAt: new Date("2026-11-19T00:00:00Z"),
  updatedAt: new Date("2026-11-19T00:00:00Z"),
  ...over,
});

const secrets = (n: number) => ({
  title: `SEGREDO_TITULO_${n}`,
  artist: `SEGREDO_ARTISTA_${n}`,
  cover: `https://img.example/SEGREDO_CAPA_${n}.jpg`,
  youtube: `yt${n}_AAAAAAA`,
  spotify: `SEGREDO_SPOTIFY_${n}`,
  note: `SEGREDO_BILHETE_${n} alfa beta gama delta epsilon`,
  lyrics: `SEGREDO_LETRA_${n}`,
  translation: `SEGREDO_TRADUCAO_${n}`,
});

function view(
  count: number,
  now: number,
  over: { playlist?: Partial<Playlist>; started?: Date; note?: string } = {},
) {
  const tracks: Track[] = [];
  const notes = new Map<string, TrackNote>();
  const texts = new Map<string, TrackText[]>();
  for (let n = 1; n <= count; n++) {
    const s = { ...secrets(n), ...(over.note === undefined ? {} : { note: over.note }) };
    const id = `TRACK_UUID_${n}`;
    const at = new Date("2026-11-19T00:00:00Z");
    tracks.push({
      id,
      playlistId: "PLAYLIST_UUID_SEGREDO",
      position: n,
      title: s.title,
      artist: s.artist,
      coverUrl: s.cover,
      youtubeId: s.youtube,
      youtubeStart: 0,
      youtubeMusic: false,
      spotifyId: s.spotify,
      linkStatus: "ok",
      linkCheckedAt: null,
      createdAt: at,
      updatedAt: at,
    });
    notes.set(id, {
      trackId: id,
      body: s.note,
      ...prepareNote(s.note, seededRandom(n)),
      updatedAt: at,
    });
    texts.set(
      id,
      (["lyrics", "translation"] as const).map((kind) => ({
        id: `TEXT_${kind}_${n}`,
        trackId: id,
        kind,
        lang: "pt-BR",
        body: s[kind],
        updatedAt: at,
      })),
    );
  }
  return toListenerView({
    playlist: playlist(over.playlist),
    tracks,
    notes,
    texts,
    listenerStartedAt: over.started ?? null,
    now: new Date(now),
  });
}

const render = (v: ReturnType<typeof view>) =>
  renderToStaticMarkup(createElement(ListenerScreen, { view: v, t, locale: "pt-BR" }));

/** Nada de uma faixa ainda não liberada pode estar no HTML (07). */
function expectNoSpoilerOf(html: string, n: number) {
  const s = secrets(n);
  for (const secret of [
    s.title,
    s.artist,
    s.cover,
    s.youtube,
    s.spotify,
    s.note,
    s.lyrics,
    s.translation,
  ]) {
    expect(html, `faixa ${n}: ${secret}`).not.toContain(secret);
  }
  expect(html).not.toContain(`TRACK_UUID_${n}`);
}

describe("estado: Começar (modo presente, sem início)", () => {
  const v = view(3, T0 + DAY, { playlist: { calendarMode: "per_listener" } });
  const html = render(v);

  it("mostra o cartão com o botão e nenhuma faixa", () => {
    expect(html).toContain("Esta playlist começa quando você quiser.");
    expect(html).toContain("Uma música por dia, a partir de agora.");
    expect(html).toContain(">Começar hoje</button>");
    expect(html).not.toContain('class="days"');
    expect(html).not.toContain("Todas as faixas");
    expect(html).not.toContain("Dia 0 de");
  });

  it("não deixa nada de faixa no HTML", () => {
    for (let n = 1; n <= 3; n++) expectNoSpoilerOf(html, n);
    expect(html).not.toContain("Faixa 1");
  });

  it("o cabeçalho da playlist aparece", () => {
    expect(html).toContain('<h1 class="display" id="playlist-title">Doze canções</h1>');
    expect(html).toContain("Uma playlist de Ana");
  });
});

describe("estado: antes da primeira faixa", () => {
  const early = render(view(3, T0 - 3 * DAY)); // nada em revelação ainda
  const revealing = render(view(3, T0 - 12 * HOUR)); // a faixa 1 chega em 12 h

  it("só o cartão da próxima faixa e a lista, sem cartão de hoje nem selo de dia", () => {
    expect(early).toContain("Próxima · faixa 1");
    expect(revealing).toContain("Amanhã · faixa 1");
    for (const html of [early, revealing]) {
      expect(html).not.toContain("Hoje · faixa");
      expect(html).not.toContain("Última faixa");
      expect(html).not.toContain('class="badge">Dia ');
      expect(html).toContain("0 de 3 liberadas");
    }
  });

  it("nenhuma faixa vaza; o bilhete em revelação aparece só em palavras soltas", () => {
    for (const html of [early, revealing]) {
      for (let n = 1; n <= 3; n++) expectNoSpoilerOf(html, n);
    }
    expect(revealing).toContain("scramble__word");
    expect(early).not.toContain("scramble__word");
  });

  it("faixa fechada longe: texto do bilhete futuro e contagem em dias", () => {
    const far = render(view(3, T0 - 10 * DAY));
    expect(far).toContain("O bilhete aparece 24 h antes da música.");
    expect(far).toContain('<p class="countdown">10 dias</p>');
  });

  it("com dias curtos de demonstração, o texto diz a antecedência de verdade (R-13)", () => {
    const short = render(view(3, T0 - 10 * DAY, { playlist: { dayLengthSeconds: 300 } }));
    expect(short).toContain("O bilhete aparece 5 min antes da música.");
    expect(short).not.toContain("24 h");
  });

  it("mostra a contagem com a hora do servidor e a capa de cadeado", () => {
    expect(revealing).toContain('<p class="countdown">12:00:00</p>');
    expect(revealing).toContain("Chega em");
    expect(revealing).toContain('class="cover cover--locked"');
  });
});

describe("estado: normal (faixas 1 e 2 liberadas, 3 em revelação)", () => {
  const html = render(view(5, T0 + DAY + HOUR)); // 02/12 01:00

  it("TodayCard da última liberada e NextCard da primeira fechada", () => {
    expect(html).toContain("Hoje · faixa 2");
    expect(html).toContain("Amanhã · faixa 3");
    expect(html).toContain("Liberada às 0:00");
    expect(html).toContain('<h2 class="track__title" id="today-title">SEGREDO_TITULO_2</h2>');
  });

  it("o selo do cabeçalho e o contador seguem as liberadas", () => {
    expect(html).toContain('<span class="badge">Dia 2 de 5</span>');
    expect(html).toContain("2 de 5 liberadas");
    expect(html).toContain('aria-valuenow="2"');
    expect(html).toContain('aria-valuemax="5"');
    expect(html).toContain("--value:40%");
  });

  it("o medidor tem uma casa decimal, como no protótipo (5 de 12 = 41,7%)", () => {
    const five = render(view(12, T0 + 4 * DAY + HOUR));
    expect(five).toContain('aria-valuenow="5"');
    expect(five).toContain("--value:41.7%");
    expect(five).toContain("Dia 5 de 12");
  });

  it("o bilhete da faixa liberada sai inteiro, com a assinatura", () => {
    expect(html).toContain(
      '<blockquote class="note">SEGREDO_BILHETE_2 alfa beta gama delta epsilon</blockquote>',
    );
    expect(html).toContain('<figcaption class="note__by">— Ana</figcaption>');
  });

  it("botões de abrir: links https simples, o principal primeiro, Spotify em 'Outras opções'", () => {
    expect(html).toContain(
      '<a class="btn btn--primary btn--block" href="https://www.youtube.com/watch?v=yt2_AAAAAAA" rel="noopener noreferrer"',
    );
    // Só o primeiro é primário; o do navegador é o botão comum. (O diálogo de denúncia fica de fora.)
    expect(html.replace(/<dialog[\s\S]*?<\/dialog>/, "").match(/btn--primary/g)).toHaveLength(1);
    expect(html).toContain(
      '<a class="btn btn--block" href="https://www.youtube.com/watch?v=yt2_AAAAAAA"',
    );
    expect(html).toContain("Abrir no app do YouTube");
    expect(html).toContain("Abrir no navegador");
    expect(html).toContain('<details class="disclosure">');
    expect(html).toContain('href="https://open.spotify.com/track/SEGREDO_SPOTIFY_2"');
    expect(html).not.toContain("target=");
    expect(html).toContain("No app do Spotify a música continua com a tela bloqueada.");
  });

  it("a lista marca a de hoje e esconde o que é das fechadas", () => {
    expect(html).toContain('<li class="day day--today" aria-current="true">');
    expect(html).toContain('<span class="badge badge--accent">Hoje</span>');
    expect(html).toContain("SEGREDO_ARTISTA_2 · hoje");
    expect(html).toContain("SEGREDO_ARTISTA_1 · 1 de dez.");
    expect(html).toContain("Bilhete em revelação");
    expect(html).toContain("Amanhã, 0:00");
    expect(html).toContain(">Faixa 4<");
    expect(html).toContain(">Faixa 5<");
  });

  it("nenhum dado das faixas 3, 4 e 5 chega ao HTML", () => {
    for (const n of [3, 4, 5]) expectNoSpoilerOf(html, n);
  });

  it("o bilhete da 3 aparece embaralhado, nunca inteiro nem na ordem certa", () => {
    expect(html).toContain('class="scramble" aria-hidden="true"');
    expect(html).toContain("Mensagem em revelação, 4%.");
    const words = [
      ...html.matchAll(
        /<span data-id="[^"]+" class="scramble__word[^"]*"[^>]*><span>([^<]*)<\/span>/g,
      ),
    ].map((m) => m[1]);
    expect(words.slice().sort()).toEqual(
      "SEGREDO_BILHETE_3 alfa beta gama delta epsilon".split(" ").sort(),
    );
    expect(words).not.toEqual("SEGREDO_BILHETE_3 alfa beta gama delta epsilon".split(" "));
  });
});

describe("T33: botões, letra, lista e contagem no HTML do servidor", () => {
  const html = render(view(5, T0 + DAY + HOUR)); // 02/12 01:00: faixas 1 e 2 liberadas

  it("o Copiar link e o aviso “Tocando lá fora” estão no cartão de hoje", () => {
    const today = html.slice(
      html.indexOf('aria-labelledby="today-title"'),
      html.indexOf('aria-labelledby="next-title"'),
    );
    expect(today).toContain("Copiar link");
    expect(today).toContain('<div class="banner" hidden="" aria-hidden="true">');
    expect(today).toContain('<p class="visually-hidden" role="status"></p>');
  });

  it("a letra e a tradução da faixa de hoje saem em abas, depois dos botões", () => {
    expect(html).toContain('role="tablist" aria-label="Letra da música"');
    expect(html).toContain("Original · PT");
    expect(html).toContain("Tradução · PT");
    expect(html).toContain("SEGREDO_LETRA_2");
    expect(html).toContain("SEGREDO_TRADUCAO_2");
    expect(html.indexOf("tablist")).toBeGreaterThan(html.indexOf("tela bloqueada"));
  });

  it("a letra de uma faixa que não é a de hoje não aparece na página", () => {
    expect(html).not.toContain("SEGREDO_LETRA_1");
    expect(html).not.toContain("SEGREDO_TRADUCAO_1");
  });

  it("as faixas liberadas antigas têm o status vazio até a hidratação (que lê o localStorage)", () => {
    const first = html.slice(
      html.indexOf('<li class="day">'),
      html.indexOf("</li>", html.indexOf('<li class="day">')),
    );
    expect(first).toContain("SEGREDO_TITULO_1");
    expect(first).toContain('<span class="day__status"></span>');
    expect(html).not.toContain("Não ouvida");
    expect(html).not.toContain("day__status--done");
  });

  it("o aviso de navegador embutido não vem do servidor", () => {
    expect(html).not.toContain("navegador de outro app");
  });

  it("a contagem da próxima faixa é o valor do servidor, dentro do cartão dela", () => {
    const next = html.slice(html.indexOf('aria-labelledby="next-title"'));
    expect(next).toContain('<p class="countdown">23:00:00</p>');
  });

  it("o bilhete e a letra do cartão de hoje não repetem nada de faixa fechada", () => {
    for (const n of [3, 4, 5]) expectNoSpoilerOf(html, n);
  });
});

describe("bilhete curto demais para embaralhar (menos de 4 letras)", () => {
  // A view manda `reveal: null`: o bilhete só aparece na liberação (D-003).
  const html = render(view(5, T0 + DAY + HOUR, { note: "Oi" }));

  it("a próxima faixa mostra só a contagem, sem bilhete nem texto sobre ele", () => {
    expect(html).toContain("Amanhã · faixa 3");
    expect(html).toContain('<p class="countdown">23:00:00</p>');
    expect(html).not.toContain('class="scramble"');
    expect(html).not.toContain("Mensagem em revelação");
    expect(html).not.toContain("está se organizando");
    expect(html).not.toContain("O bilhete aparece 24 h antes da música.");
  });

  it("a lista não promete um bilhete em revelação que não existe", () => {
    expect(html).not.toContain("Bilhete em revelação");
    expect(html).toContain(">Faixa 3<");
  });

  it("o bilhete curto da faixa liberada sai inteiro", () => {
    expect(html).toContain('<blockquote class="note">Oi</blockquote>');
  });
});

describe("estado: completa", () => {
  it("aviso e a última faixa como 'Hoje' até um dia depois da última liberação", () => {
    const html = render(view(3, T0 + 2 * DAY + HOUR));
    expect(html).toContain("Playlist completa. Todas as músicas chegaram.");
    expect(html).toContain("Hoje · faixa 3");
    expect(html).not.toContain("Chega em");
    expect(html).not.toContain('class="card card--quiet');
    expect(html).toContain("3 de 3 liberadas");
    expect(html).toContain('<span class="badge">Dia 3 de 3</span>');
  });

  it("depois disso, 'Última faixa' e nenhuma linha marcada como hoje", () => {
    const html = render(view(3, T0 + 9 * DAY));
    expect(html).toContain("Última faixa · faixa 3");
    expect(html).not.toContain("Hoje · faixa");
    expect(html).not.toContain("day--today");
    expect(html).not.toContain("aria-current");
  });
});

describe("T40: botão do calendário", () => {
  const SLUG = "doze-cancoes-k7qx9m2p";
  const link = `<a class="btn btn--sm" href="/p/${SLUG}/calendario.ics" download="sereno-${SLUG}.ics">`;

  it("aparece no cabeçalho enquanto falta alguma faixa, com o aviso de que não revela a música", () => {
    for (const now of [T0 - 3 * DAY, T0 - 12 * HOUR, T0 + DAY + HOUR]) {
      const html = render(view(5, now));
      expect(html, new Date(now).toISOString()).toContain(link);
      expect(html).toContain("Adicionar ao calendário");
      expect(html).toContain("Avisa na hora de cada faixa, sem revelar a música.");
    }
  });

  it("a última faixa chegando já não precisa dele", () => {
    expect(render(view(3, T0 + 2 * DAY + HOUR))).not.toContain("calendario.ics");
    expect(render(view(3, T0 + 9 * DAY))).not.toContain("calendario.ics");
  });

  it("no modo presente, só depois de começar (antes o arquivo sairia vazio)", () => {
    const present = { playlist: { calendarMode: "per_listener" } } as const;
    expect(render(view(3, T0 + DAY, present))).not.toContain("calendario.ics");
    const started = render(view(3, T0 + DAY, { ...present, started: new Date(T0 + DAY) }));
    expect(started).toContain(link);
  });

  it("o botão não traz nada de faixa fechada", () => {
    const html = render(view(5, T0 + DAY + HOUR));
    const hero = html.slice(html.indexOf('id="playlist-title"'), html.indexOf("Hoje · faixa"));
    expect(hero).toContain("calendario.ics");
    for (let n = 3; n <= 5; n++) expectNoSpoilerOf(hero, n);
  });
});

describe("lista de faixas fechadas", () => {
  const rows = (html: string) => [...html.matchAll(/<li class="day/g)].length;

  it("mostra até 3 fechadas e junta o resto em 'Mais N faixas'", () => {
    const html = render(view(8, T0 - 5 * DAY)); // todas fechadas
    expect(rows(html)).toBe(4);
    expect(html).toContain("Mais 5 faixas");
    expect(html).toContain("Até ter., 8 de dez."); // a 8ª faixa é liberada em 1 dez + 7 dias
    expect(html).toContain('<span class="day__n">…</span>');
  });

  it("com só uma sobrando, mostra a faixa em vez de 'Mais 1 faixa'", () => {
    const html = render(view(4, T0 - 5 * DAY));
    expect(rows(html)).toBe(4);
    expect(html).not.toContain("Mais ");
    expect(html).toContain(">Faixa 4<");
  });

  it("com duas sobrando, junta as duas", () => {
    const html = render(view(5, T0 - 5 * DAY));
    expect(rows(html)).toBe(4);
    expect(html).toContain("Mais 2 faixas");
  });

  it("as liberadas aparecem todas", () => {
    const html = render(view(8, T0 + 5 * DAY + HOUR)); // faixas 1 a 6 liberadas
    expect(html).toContain("6 de 8 liberadas");
    for (let n = 1; n <= 6; n++) expect(html).toContain(`SEGREDO_TITULO_${n}`);
    for (const n of [7, 8]) expectNoSpoilerOf(html, n);
  });
});

describe("acessibilidade e marcação do protótipo", () => {
  const html = render(view(5, T0 + DAY + HOUR));

  it("um só h1 e seções ligadas aos seus títulos", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    for (const id of ["playlist-title", "today-title", "next-title", "all-title"]) {
      expect(html).toContain(`aria-labelledby="${id}"`);
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("a capa e o bilhete embaralhado ficam fora dos leitores de tela; o progresso é lido", () => {
    expect(html).toContain('class="cover" style="--cover-a');
    expect(html).toMatch(/class="cover"[^>]*aria-hidden="true"/);
    expect(html).toContain(
      '<p class="visually-hidden" aria-live="polite">Mensagem em revelação, 4%.</p>',
    );
  });

  it("o medidor da playlist é uma barra de progresso rotulada", () => {
    expect(html).toContain('role="progressbar" aria-label="Progresso da playlist"');
  });
});

describe("textos que alguém digitou saem escapados", () => {
  it("título, descrição e nome com HTML não viram marcação", () => {
    const html = render(
      view(2, T0 + HOUR, {
        playlist: {
          title: "<img src=x onerror=alert(1)>",
          description: "<b>oi</b>",
          creatorName: "A&B",
        },
      }),
    );
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>oi</b>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("Uma playlist de A&amp;B");
  });
});

describe("sem nome do criador nem descrição", () => {
  it("omite a linha de quem enviou, a assinatura e a descrição", () => {
    const html = render(
      view(3, T0 + DAY + HOUR, { playlist: { creatorName: null, description: null } }),
    );
    expect(html).not.toContain("Uma playlist de");
    expect(html).not.toContain("note__by");
    expect(html).not.toContain("está se organizando");
    expect(html).not.toContain('<p class="muted">');
  });
});
