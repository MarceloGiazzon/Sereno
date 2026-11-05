import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../../core/random";
import { planNote, prepareNote } from "../../core/reveal";
import type { Playlist, Track, TrackNote, TrackText } from "../db/schema";
import {
  calendarConfigOf,
  releasedReveal,
  toListenerView,
  toPausedView,
  toPublicPlaylist,
  type ListenerInput,
  type ListenerTrack,
} from "./listener";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1); // 2026-12-01T00:00Z: a faixa 1 é liberada neste instante

/** Fuso UTC às 00:00: a faixa n é liberada em T0 + (n − 1) dias, e a janela de revelação é o dia anterior. */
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
  epilogue: null,
  repliesEnabled: false,
  theme: "sereno",
  ownerUserId: null,
  audience: "link",
  status: "published",
  publishedAt: new Date("2026-11-20T00:00:00Z"),
  removedAt: null,
  createdAt: new Date("2026-11-19T00:00:00Z"),
  updatedAt: new Date("2026-11-19T00:00:00Z"),
  ...over,
});

interface Secrets {
  title: string;
  artist: string;
  cover: string;
  youtube: string;
  spotify: string;
  noteBody: string;
  lyrics: string;
  translation: string;
  chords: string;
  trackId: string;
}

const secretsOf = (n: number): Secrets => ({
  title: `SEGREDO_TITULO_${n}`,
  artist: `SEGREDO_ARTISTA_${n}`,
  cover: `https://img.example/SEGREDO_CAPA_${n}.jpg`,
  youtube: `yt${n}_AAAAAAA`,
  spotify: `SEGREDO_SPOTIFY_${n}`,
  noteBody: `SEGREDO_BILHETE_${n} alfa beta gama delta epsilon`,
  lyrics: `SEGREDO_LETRA_${n}`,
  translation: `SEGREDO_TRADUCAO_${n}`,
  chords: `SEGREDO_CIFRA_${n}`,
  trackId: `TRACK_UUID_SEGREDO_${n}`,
});

function buildInput(
  n: number,
  over: { now: Date; listenerStartedAt?: Date | null; playlist?: Partial<Playlist> },
): ListenerInput {
  const tracks: Track[] = [];
  const notes = new Map<string, TrackNote>();
  const texts = new Map<string, TrackText[]>();
  for (let pos = 1; pos <= n; pos++) {
    const s = secretsOf(pos);
    tracks.push({
      id: s.trackId,
      playlistId: "PLAYLIST_UUID_SEGREDO",
      position: pos,
      title: s.title,
      artist: s.artist,
      coverUrl: s.cover,
      youtubeId: s.youtube,
      youtubeStart: pos === 3 ? 42 : 0,
      youtubeMusic: false,
      spotifyId: s.spotify,
      linkStatus: "ok",
      linkCheckedAt: null,
      createdAt: new Date("2026-11-19T00:00:00Z"),
      updatedAt: new Date("2026-11-19T00:00:00Z"),
    });
    notes.set(s.trackId, {
      trackId: s.trackId,
      body: s.noteBody,
      ...prepareNote(s.noteBody, seededRandom(pos)),
      updatedAt: new Date("2026-11-19T00:00:00Z"),
    });
    const text = (kind: TrackText["kind"], body: string): TrackText => ({
      id: `TEXT_UUID_${kind}_${pos}`,
      trackId: s.trackId,
      kind,
      lang: "pt-BR",
      body,
      updatedAt: new Date("2026-11-19T00:00:00Z"),
    });
    texts.set(s.trackId, [
      text("lyrics", s.lyrics),
      text("translation", s.translation),
      text("chords", s.chords),
    ]);
  }
  return {
    playlist: playlist(over.playlist),
    tracks,
    notes,
    texts,
    listenerStartedAt: over.listenerStartedAt ?? null,
    now: over.now,
  };
}

const allSecrets = (s: Secrets) => [
  s.title,
  s.artist,
  s.cover,
  s.youtube,
  s.spotify,
  s.noteBody,
  s.lyrics,
  s.translation,
  s.chords,
];

/** A faixa n está liberada em `now`? Aritmética direta, de propósito independente do código testado. */
const isReleased = (n: number, now: Date) => now.getTime() >= T0 + (n - 1) * DAY;

const sortedKeys = (value: object) => Object.keys(value).sort();
const sortedIds = (texts: { id: string; t: string }[]) =>
  texts.slice().sort((a, b) => a.id.localeCompare(b.id));

const INSTANTS: [string, Date][] = [
  ["antes do início", new Date("2026-11-20T00:00:00Z")],
  ["no começo da revelação da faixa 1", new Date(T0 - DAY)],
  ["no meio da revelação da faixa 3", new Date("2026-12-02T15:00:00Z")],
  ["1 ms antes da liberação da faixa 3", new Date(T0 + 2 * DAY - 1)],
  ["na liberação da faixa 3", new Date(T0 + 2 * DAY)],
  ["no fim", new Date("2026-12-10T00:00:00Z")],
];

describe("toListenerView: nada de faixa não liberada no JSON", () => {
  it.each(INSTANTS)("%s", (_name, now) => {
    const view = toListenerView(buildInput(5, { now }));
    const json = JSON.stringify(view);
    let released = 0;

    for (let n = 1; n <= 5; n++) {
      const secrets = secretsOf(n);
      if (isReleased(n, now)) {
        released++;
        // controle positivo: se a faixa liberada não aparecer, o teste estaria vazio
        for (const value of allSecrets(secrets)) expect(json, `faixa ${n}`).toContain(value);
      } else {
        for (const value of allSecrets(secrets)) {
          expect(json, `faixa ${n} não liberada vazou "${value}"`).not.toContain(value);
        }
      }
    }
    expect(view.kind).toBe("ready");
    if (view.kind === "ready") expect(view.playlist.releasedCount).toBe(released);
  });

  it("nenhum identificador interno chega ao ouvinte", () => {
    for (const [, now] of INSTANTS) {
      const json = JSON.stringify(toListenerView(buildInput(5, { now })));
      expect(json).not.toContain("PLAYLIST_UUID_SEGREDO");
      expect(json).not.toContain("EDIT_TOKEN_HASH_SEGREDO");
      expect(json).not.toContain("TRACK_UUID_SEGREDO");
      expect(json).not.toContain("TEXT_UUID");
      expect(json).not.toContain("editTokenHash");
      expect(json).not.toContain("playlistId");
      expect(json).not.toContain("linkStatus");
      expect(json).not.toContain("initialOrder");
      expect(json).not.toContain("settleOrder");
      expect(json).not.toContain("tokenIds");
    }
  });

  it("o bilhete de uma faixa em revelação aparece embaralhado, nunca inteiro nem na ordem certa", () => {
    const view = toListenerView(
      buildInput(5, { now: new Date(T0 + 2 * DAY - 1) }), // a faixa 3 vai ser liberada em 1 ms
    );
    if (view.kind !== "ready") throw new Error("esperava ready");
    const track = view.tracks[2]!; // a janela da faixa 4 só abre na liberação da 3
    expect(track).toMatchObject({ position: 3, phase: "revealing" });
    if (track.phase !== "revealing" || !track.reveal) throw new Error("esperava um reveal");
    const original = secretsOf(3).noteBody.split(" ");
    expect(track.reveal.tokens.map((t) => t.t).sort()).toEqual(original.slice().sort());
    expect(track.reveal.tokens.map((t) => t.t)).not.toEqual(original);
    expect(JSON.stringify(view)).not.toContain(secretsOf(3).noteBody);
  });
});

describe("toListenerView: formato exato de cada fase", () => {
  const trackAt = (pos: number, now: Date): ListenerTrack => {
    const view = toListenerView(buildInput(5, { now }));
    if (view.kind !== "ready") throw new Error("esperava ready");
    return view.tracks[pos - 1]!;
  };

  it("locked: só position, phase, releaseAt e quando o bilhete começa a aparecer", () => {
    const track = trackAt(5, new Date("2026-12-02T15:00:00Z"));
    expect(sortedKeys(track)).toEqual(["phase", "position", "releaseAt", "revealStartAt"]);
    expect(track).toEqual({
      position: 5,
      phase: "locked",
      releaseAt: "2026-12-05T00:00:00.000Z",
      revealStartAt: "2026-12-04T00:00:00.000Z",
    });
  });

  it("revealing: position, phase, releaseAt e reveal, com chaves exatas no payload", () => {
    const track = trackAt(3, new Date("2026-12-02T15:00:00Z"));
    expect(sortedKeys(track)).toEqual(["phase", "position", "releaseAt", "reveal"]);
    if (track.phase !== "revealing" || !track.reveal) throw new Error("esperava um reveal");
    expect(sortedKeys(track.reveal)).toEqual([
      "groups",
      "nextChangeAt",
      "progress",
      "settled",
      "tokens",
      "total",
    ]);
    for (const token of track.reveal.tokens)
      expect(sortedKeys(token)).toEqual(["id", "settled", "t"]);
    expect(track.reveal.total).toBe(6);
  });

  it("released: tudo o que a interface mostra, e nada além", () => {
    const track = trackAt(3, new Date("2026-12-10T00:00:00Z"));
    expect(sortedKeys(track)).toEqual([
      "artist",
      "chords",
      "coverUrl",
      "links",
      "lyrics",
      "note",
      "phase",
      "position",
      "releaseAt",
      "title",
      "translation",
    ]);
    expect(track).toEqual({
      position: 3,
      phase: "released",
      releaseAt: "2026-12-03T00:00:00.000Z",
      title: "SEGREDO_TITULO_3",
      artist: "SEGREDO_ARTISTA_3",
      coverUrl: "https://img.example/SEGREDO_CAPA_3.jpg",
      links: {
        youtube: { id: "yt3_AAAAAAA", start: 42, music: false },
        spotify: { id: "SEGREDO_SPOTIFY_3" },
      },
      note: secretsOf(3).noteBody,
      lyrics: { lang: "pt-BR", body: "SEGREDO_LETRA_3" },
      translation: { lang: "pt-BR", body: "SEGREDO_TRADUCAO_3" },
      chords: { body: "SEGREDO_CIFRA_3" },
    });
  });

  it("released sem bilhete, sem textos e com um link só", () => {
    const input = buildInput(1, { now: new Date("2026-12-10T00:00:00Z") });
    input.notes.clear();
    input.texts.clear();
    input.tracks[0]!.spotifyId = null;
    input.tracks[0]!.coverUrl = null;
    const view = toListenerView(input);
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks[0]).toMatchObject({
      note: null,
      lyrics: null,
      translation: null,
      chords: null,
      coverUrl: null,
      links: { youtube: { id: "yt1_AAAAAAA", start: 0, music: false } },
    });
    expect(sortedKeys((view.tracks[0] as { links: object }).links)).toEqual(["youtube"]);
  });

  it("a playlist pública tem só os campos públicos", () => {
    const view = toListenerView(buildInput(5, { now: new Date("2026-12-02T15:00:00Z") }));
    expect(sortedKeys(view)).toEqual(["kind", "playlist", "repliesOpen", "serverNow", "tracks"]);
    expect(view.playlist).toEqual({
      slug: "doze-cancoes-k7qx9m2p",
      title: "Doze canções",
      description: "Uma música por dia",
      creatorName: "Ana",
      trackCount: 5,
      releasedCount: 2,
      calendarMode: "fixed",
      timezone: "UTC",
      releaseTime: "00:00",
      finished: false,
      theme: "sereno",
    });
    expect(view.serverNow).toBe("2026-12-02T15:00:00.000Z");
  });

  it("finished só quando todas foram liberadas", () => {
    const at = (now: string) =>
      toListenerView(buildInput(3, { now: new Date(now) })).playlist.finished;
    expect(at("2026-12-02T23:59:59Z")).toBe(false);
    expect(at("2026-12-03T00:00:00Z")).toBe(true);
  });

  it("playlist sem faixas: pronta, vazia e não finalizada", () => {
    const view = toListenerView(buildInput(0, { now: new Date("2026-12-10T00:00:00Z") }));
    expect(view).toMatchObject({ kind: "ready", tracks: [] });
    expect(view.playlist).toMatchObject({ trackCount: 0, releasedCount: 0, finished: false });
  });

  it("ordena por position mesmo que as faixas cheguem fora de ordem", () => {
    const input = buildInput(4, { now: new Date("2026-12-10T00:00:00Z") });
    input.tracks.reverse();
    const view = toListenerView(input);
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks.map((t) => t.position)).toEqual([1, 2, 3, 4]);
    expect(view.tracks.map((t) => (t.phase === "released" ? t.title : ""))).toEqual([
      "SEGREDO_TITULO_1",
      "SEGREDO_TITULO_2",
      "SEGREDO_TITULO_3",
      "SEGREDO_TITULO_4",
    ]);
  });

  it("não altera o que recebeu", () => {
    const input = buildInput(4, { now: new Date("2026-12-02T15:00:00Z") });
    input.tracks.reverse();
    const idsBefore = input.tracks.map((t) => t.id);
    toListenerView(input);
    expect(input.tracks.map((t) => t.id)).toEqual(idsBefore);
  });
});

describe("toListenerView: IDs opacos e nunca completo antes da hora", () => {
  it("ordenar as palavras pelo ID não reproduz o texto (50 sementes, no máximo 1 acerto)", () => {
    let reproduced = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const input = buildInput(3, { now: new Date("2026-12-01T15:00:00Z") });
      const trackId = secretsOf(2).trackId;
      const body = "um dois tres quatro cinco seis sete oito";
      input.notes.set(trackId, {
        trackId,
        body,
        ...prepareNote(body, seededRandom(seed)),
        updatedAt: new Date(),
      });
      const view = toListenerView(input);
      if (view.kind !== "ready") throw new Error("esperava ready");
      const track = view.tracks[1]!;
      if (track.phase !== "revealing" || !track.reveal) throw new Error("esperava um reveal");
      if (
        sortedIds(track.reveal.tokens)
          .map((t) => t.t)
          .join(" ") === body
      )
        reproduced++;
    }
    expect(reproduced).toBeLessThanOrEqual(1);
  });

  it("1 ms antes da liberação a ordem exibida não é a original, para qualquer semente", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const input = buildInput(2, { now: new Date(T0 + DAY - 1) });
      const trackId = secretsOf(2).trackId;
      const body = "um dois tres quatro";
      input.notes.set(trackId, {
        trackId,
        body,
        ...prepareNote(body, seededRandom(seed)),
        updatedAt: new Date(),
      });
      const view = toListenerView(input);
      if (view.kind !== "ready") throw new Error("esperava ready");
      const track = view.tracks[1]!;
      if (track.phase !== "revealing" || !track.reveal) throw new Error("esperava um reveal");
      expect(
        track.reveal.tokens.map((t) => t.t),
        `semente ${seed}`,
      ).not.toEqual(body.split(" "));
    }
  });
});

describe("releasedReveal: o bilhete inteiro só depois da hora (T64)", () => {
  const body = "um dois tres quatro cinco seis";
  const note = (text = body): TrackNote => ({
    trackId: "t",
    body: text,
    ...prepareNote(text, seededRandom(7)),
    updatedAt: new Date(),
  });
  const start = new Date(T0 - DAY);
  const release = new Date(T0);

  it("antes da liberação, nada; a partir dela, todas as peças na ordem certa", () => {
    expect(releasedReveal(note(), start, release, new Date(T0 - 1))).toBeNull();
    const reveal = releasedReveal(note(), start, release, release)!;
    expect(reveal.tokens.map((token) => token.t).join(" ")).toBe(body);
    expect(reveal.tokens.every((token) => token.settled)).toBe(true);
    expect(reveal).toMatchObject({ settled: 6, total: 6, progress: 1, nextChangeAt: null });
  });

  it("os ids são os da revelação, para a tela assentar as mesmas peças", () => {
    const prepared = note();
    const reveal = releasedReveal(prepared, start, release, new Date(T0 + 5))!;
    expect(reveal.tokens.map((token) => token.id)).toEqual(prepared.tokenIds);
  });

  it("sem bilhete, ou bilhete que não se embaralha, nada", () => {
    expect(releasedReveal(undefined, start, release, release)).toBeNull();
    expect(releasedReveal(note("Oi"), start, release, release)).toBeNull();
  });
});

describe("toListenerView: bilhete curto (D-003, D-019)", () => {
  const withNote = (body: string) => {
    const input = buildInput(2, { now: new Date("2026-12-01T15:00:00Z") });
    const trackId = secretsOf(2).trackId;
    input.notes.set(trackId, {
      trackId,
      body,
      ...prepareNote(body, seededRandom(7)),
      updatedAt: new Date(),
    });
    return input;
  };
  const reveal = (body: string) => {
    const view = toListenerView(withNote(body));
    if (view.kind !== "ready") throw new Error("esperava ready");
    const track = view.tracks[1]!;
    if (track.phase !== "revealing") throw new Error("esperava revealing");
    return { track, json: JSON.stringify(view) };
  };

  it.each([["Oi"], ["Sim"], ["aaaa"], ["Oi!!"], ["la la la la la"]])(
    "%j é curto demais ou sem variedade: não sai durante a revelação",
    (body) => {
      const { track, json } = reveal(body);
      expect(track).toEqual({
        position: 2,
        phase: "revealing",
        releaseAt: "2026-12-02T00:00:00.000Z",
        reveal: null,
      });
      expect(json).not.toContain(body);
    },
  );

  it("e aparece inteiro na liberação", () => {
    const input = withNote("Oi");
    input.now = new Date("2026-12-02T00:00:00Z");
    const view = toListenerView(input);
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks[1]).toMatchObject({ phase: "released", note: "Oi" });
  });

  it.each([["Saudade."], ["Zumbido Fantasma"], ["um dois tres"], ["um dois tres quatro"]])(
    "%j tem menos de 5 palavras: sai por letras, com o tamanho das palavras e sem o texto",
    (body) => {
      const { track, json } = reveal(body);
      const plan = planNote(body);
      expect(plan.mode).toBe("letters");
      expect(track.reveal?.total).toBe(plan.tokens.length);
      expect(track.reveal?.groups).toEqual(plan.groups);
      // As letras saem, a palavra inteira e o bilhete não.
      for (const word of body.split(" ")) expect(json).not.toContain(`"${word}"`);
      expect(json).not.toContain(body);
      const shown = track.reveal!.tokens.map((t) => t.t);
      expect(shown.join("")).not.toBe(plan.tokens.join(""));
    },
  );

  it("cinco palavras são embaralhadas por palavras, sem grupos (D-021)", () => {
    const { track } = reveal("um dois tres quatro cinco");
    expect(track.reveal?.total).toBe(5);
    expect(track.reveal?.groups).toBeNull();
  });

  it("linha gravada antes do modo letras (words com 3 palavras) não sai", () => {
    const input = withNote("um dois tres");
    const trackId = secretsOf(2).trackId;
    const old = input.notes.get(trackId)!;
    input.notes.set(trackId, {
      ...old,
      mode: "words",
      groups: null,
      tokens: ["um", "dois", "tres"],
      initialOrder: [1, 2, 0],
      settleOrder: [0, 1, 2],
      tokenIds: ["a", "b", "c"],
    });
    const view = toListenerView(input);
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks[1]).toMatchObject({ phase: "revealing", reveal: null });
  });

  it("faixa em revelação sem bilhete: reveal nulo", () => {
    const input = buildInput(2, { now: new Date("2026-12-01T15:00:00Z") });
    input.notes.clear();
    const view = toListenerView(input);
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks[1]).toMatchObject({ phase: "revealing", reveal: null });
  });
});

describe("toListenerView: modo presente", () => {
  const present = { calendarMode: "per_listener" as const };

  it("sem início do ouvinte: needs-start, sem nenhuma faixa no JSON", () => {
    for (const [, now] of INSTANTS) {
      const view = toListenerView(
        buildInput(5, { now, playlist: present, listenerStartedAt: null }),
      );
      expect(view.kind).toBe("needs-start");
      expect(sortedKeys(view)).toEqual(["kind", "playlist", "serverNow"]);
      expect(view.playlist).toMatchObject({ trackCount: 5, releasedCount: 0, finished: false });
      const json = JSON.stringify(view);
      for (let n = 1; n <= 5; n++) {
        for (const value of allSecrets(secretsOf(n))) expect(json).not.toContain(value);
        expect(json).not.toContain("releaseAt");
      }
    }
  });

  it("com o início do ouvinte, as fases saem do início dele", () => {
    // Começou em T0 + 10 dias: a faixa 1 acabou de ser liberada e a 2 já está em revelação.
    const startedAt = new Date(T0 + 10 * DAY);
    const at = (offsetMs: number) => {
      const view = toListenerView(
        buildInput(3, {
          now: new Date(startedAt.getTime() + offsetMs),
          playlist: present,
          listenerStartedAt: startedAt,
        }),
      );
      if (view.kind !== "ready") throw new Error("esperava ready");
      return view.tracks.map((t) => t.phase);
    };
    expect(at(0)).toEqual(["released", "revealing", "locked"]);
    expect(at(DAY - 1)).toEqual(["released", "revealing", "locked"]);
    expect(at(DAY)).toEqual(["released", "released", "revealing"]);
    expect(at(-1)).toEqual(["revealing", "locked", "locked"]);
  });

  it("no modo presente, startDate e releaseTime da playlist não adiantam nada", () => {
    const startedAt = new Date(T0 + 30 * DAY);
    const view = toListenerView(
      buildInput(2, {
        now: new Date(startedAt.getTime() + 5 * 60_000),
        playlist: { ...present, startDate: "2020-01-01", releaseTime: "03:00" },
        listenerStartedAt: startedAt,
      }),
    );
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks.map((t) => t.phase)).toEqual(["released", "revealing"]);
  });

  it("no calendário fixo, o início do ouvinte é ignorado", () => {
    const view = toListenerView(
      buildInput(3, {
        now: new Date("2026-11-20T00:00:00Z"),
        listenerStartedAt: new Date("2026-01-01T00:00:00Z"),
      }),
    );
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks.map((t) => t.phase)).toEqual(["locked", "locked", "locked"]);
  });
});

describe("toListenerView: propriedade com playlists e relógios aleatórios", () => {
  const word = (pos: number, i: number) => `W${pos}x${i}`;

  const scenario = fc.record({
    trackCount: fc.integer({ min: 1, max: 12 }),
    noteWords: fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 12, maxLength: 12 }),
    seed: fc.integer({ min: 1, max: 1_000_000 }),
    perListener: fc.boolean(),
    hasStarted: fc.boolean(),
    startOffsetDays: fc.integer({ min: 0, max: 30 }),
    nowOffsetMs: fc.integer({ min: -3 * DAY, max: 16 * DAY }),
  });

  it("nunca vaza faixa não liberada, e o formato de cada fase não muda", () => {
    fc.assert(
      fc.property(scenario, (s) => {
        const startedAt =
          s.perListener && s.hasStarted ? new Date(T0 + s.startOffsetDays * DAY) : null;
        const first = s.perListener ? (startedAt?.getTime() ?? Infinity) : T0;
        const now = new Date(first === Infinity ? T0 + s.nowOffsetMs : first + s.nowOffsetMs);

        const input = buildInput(s.trackCount, {
          now,
          playlist: { calendarMode: s.perListener ? "per_listener" : "fixed" },
          listenerStartedAt: startedAt,
        });
        for (let pos = 1; pos <= s.trackCount; pos++) {
          const trackId = secretsOf(pos).trackId;
          const words = Array.from({ length: s.noteWords[pos - 1]! }, (_, i) => word(pos, i));
          if (words.length === 0) input.notes.delete(trackId);
          else {
            const body = words.join(" ");
            input.notes.set(trackId, {
              trackId,
              body,
              ...prepareNote(body, seededRandom(s.seed + pos)),
              updatedAt: new Date(),
            });
          }
        }

        const view = toListenerView(input);
        const json = JSON.stringify(view);

        if (s.perListener && !startedAt) {
          expect(view.kind).toBe("needs-start");
          expect(json).not.toContain("SEGREDO");
          expect(json).not.toContain("W1x");
          return;
        }
        if (view.kind !== "ready") throw new Error("esperava ready");
        expect(view.tracks).toHaveLength(s.trackCount);

        for (const track of view.tracks) {
          const pos = track.position;
          const releaseMs = first + (pos - 1) * DAY;
          const phase =
            now.getTime() >= releaseMs
              ? "released"
              : now.getTime() >= releaseMs - DAY
                ? "revealing"
                : "locked";
          expect(track.phase, `faixa ${pos}`).toBe(phase);

          const words = Array.from({ length: s.noteWords[pos - 1]! }, (_, i) => word(pos, i));
          if (track.phase === "released") {
            expect(sortedKeys(track)).toHaveLength(11);
            continue;
          }
          // fora da liberação: nada da música
          for (const value of allSecrets(secretsOf(pos))) expect(json).not.toContain(value);

          if (track.phase === "locked") {
            expect(sortedKeys(track)).toEqual(["phase", "position", "releaseAt", "revealStartAt"]);
            // A revelação ainda não começou: o horário dela é futuro e vem antes da liberação.
            expect(Date.parse(track.revealStartAt)).toBeGreaterThan(now.getTime());
            expect(Date.parse(track.revealStartAt)).toBeLessThan(Date.parse(track.releaseAt));
            for (const w of words) expect(json).not.toContain(w + '"');
            continue;
          }
          // em revelação
          expect(sortedKeys(track)).toEqual(["phase", "position", "releaseAt", "reveal"]);
          const plan = planNote(words.join(" "));
          if (plan.mode === "none") {
            expect(track.reveal).toBeNull();
            for (const w of words) expect(json).not.toContain(`"${w}"`);
          } else {
            expect(track.reveal).not.toBeNull();
            const shown = track.reveal!.tokens.map((t) => t.t);
            expect(shown.slice().sort()).toEqual(plan.tokens.slice().sort());
            expect(shown).not.toEqual(plan.tokens); // nunca completo
            expect(track.reveal!.settled).toBeLessThanOrEqual(plan.tokens.length - 2);
            expect(track.reveal!.groups).toEqual(plan.groups);
            // O bilhete e as palavras só saem inteiros no modo por palavras (cada peça é uma palavra).
            if (plan.mode === "letters") {
              for (const w of words) expect(json).not.toContain(`"${w}"`);
            }
          }
        }
      }),
      { numRuns: 400 },
    );
  }, 20_000); // 2,9 s sozinho; passou dos 5 s com a máquina carregada (T95/T103)
});

describe("toPublicPlaylist e calendarConfigOf", () => {
  it("toPublicPlaylist não carrega nada de faixa nem de controle", () => {
    const result = toPublicPlaylist(playlist(), 4, 4);
    expect(sortedKeys(result)).toEqual([
      "calendarMode",
      "creatorName",
      "description",
      "finished",
      "releaseTime",
      "releasedCount",
      "slug",
      "theme",
      "timezone",
      "title",
      "trackCount",
    ]);
    expect(result.finished).toBe(true);
    expect(toPublicPlaylist(playlist(), 0, 0).finished).toBe(false);
  });

  it("calendarConfigOf traduz as colunas para o calendário", () => {
    expect(
      calendarConfigOf(playlist({ calendarMode: "per_listener", dayLengthSeconds: 300 })),
    ).toEqual({
      startDate: "2026-12-01",
      releaseTime: "00:00",
      timezone: "UTC",
      mode: "per_listener",
      dayLengthSeconds: 300,
    });
  });
});

describe("toListenerView: epílogo (T76)", () => {
  const EPILOGO = "SEGREDO_EPILOGO obrigado por ouvir";
  const withEpilogue = (now: number, over: Partial<Playlist> = {}, startedAt?: Date) =>
    toListenerView(
      buildInput(3, {
        now: new Date(now),
        playlist: { epilogue: EPILOGO, ...over },
        listenerStartedAt: startedAt ?? null,
      }),
    );
  const epilogueAt = T0 + 3 * DAY; // posição N+1 = 4

  it("1 ms antes do instante N+1 só há o horário; no instante, o texto", () => {
    const before = withEpilogue(epilogueAt - 1);
    if (before.kind !== "ready") throw new Error("esperava ready");
    expect(before.epilogue).toEqual({ releaseAt: new Date(epilogueAt).toISOString() });
    expect(JSON.stringify(before)).not.toContain("SEGREDO_EPILOGO");

    const at = withEpilogue(epilogueAt);
    if (at.kind !== "ready") throw new Error("esperava ready");
    expect(at.epilogue).toEqual({ releaseAt: new Date(epilogueAt).toISOString(), body: EPILOGO });
  });

  it("antes do instante, a chave só tem `releaseAt`, em qualquer momento da playlist", () => {
    for (let now = T0 - 2 * DAY; now < epilogueAt; now += 3 * 3_600_000) {
      const view = withEpilogue(now);
      if (view.kind !== "ready") throw new Error("esperava ready");
      expect(Object.keys(view.epilogue ?? {})).toEqual(["releaseAt"]);
    }
  });

  it("playlist sem epílogo (null ou vazio) não tem a chave", () => {
    for (const epilogue of [null, ""]) {
      const view = toListenerView(
        buildInput(3, { now: new Date(epilogueAt + DAY), playlist: { epilogue } }),
      );
      expect(view.kind).toBe("ready");
      expect("epilogue" in view).toBe(false);
    }
  });

  it("modo presente: o instante conta do início do ouvinte; sem início, nada", () => {
    const startedAt = new Date(T0 + 7 * DAY + 5 * 3_600_000);
    const at = startedAt.getTime() + 3 * DAY;
    const mode = { calendarMode: "per_listener" } as const;
    const before = withEpilogue(at - 1, mode, startedAt);
    const after = withEpilogue(at, mode, startedAt);
    if (before.kind !== "ready" || after.kind !== "ready") throw new Error("esperava ready");
    expect(before.epilogue).toEqual({ releaseAt: new Date(at).toISOString() });
    expect(after.epilogue).toEqual({ releaseAt: new Date(at).toISOString(), body: EPILOGO });

    const notStarted = withEpilogue(at + 10 * DAY, mode);
    expect(notStarted.kind).toBe("needs-start");
    expect(JSON.stringify(notStarted)).not.toContain("SEGREDO_EPILOGO");
  });

  it("o epílogo não conta como faixa: total e liberadas seguem as faixas", () => {
    const view = withEpilogue(epilogueAt);
    expect(view.playlist.trackCount).toBe(3);
    expect(view.playlist.releasedCount).toBe(3);
    expect(view.playlist.finished).toBe(true);
  });
});

describe("toListenerView · respostas ao bilhete (T78)", () => {
  const now = new Date("2026-12-02T15:00:00Z");

  it("repliesOpen segue a chave da playlist e o bloqueio da instância", () => {
    const ready = (view: ReturnType<typeof toListenerView>) =>
      view.kind === "ready" ? view.repliesOpen : "needs-start";
    expect(ready(toListenerView(buildInput(3, { now })))).toBe(false);
    const on = buildInput(3, { now, playlist: { repliesEnabled: true } });
    expect(ready(toListenerView(on))).toBe(true);
    expect(ready(toListenerView({ ...on, repliesBlocked: true }))).toBe(false);
  });

  it("o modo presente sem início não diz nada das respostas", () => {
    const view = toListenerView(
      buildInput(3, { now, playlist: { repliesEnabled: true, calendarMode: "per_listener" } }),
    );
    expect(view.kind).toBe("needs-start");
    expect("repliesOpen" in view).toBe(false);
  });
});

describe("toListenerView · tema (T79)", () => {
  it("o tema vai na playlist pública, também antes de quem ouve começar", () => {
    const now = new Date("2026-12-02T15:00:00Z");
    expect(toListenerView(buildInput(3, { now })).playlist.theme).toBe("sereno");
    const ready = toListenerView(buildInput(3, { now, playlist: { theme: "brasil" } }));
    expect(ready.playlist.theme).toBe("brasil");
    const waiting = toListenerView(
      buildInput(3, { now, playlist: { theme: "eua", calendarMode: "per_listener" } }),
    );
    expect(waiting.kind).toBe("needs-start");
    expect(waiting.playlist.theme).toBe("eua");
  });
});

describe("toPausedView (T126)", () => {
  it("do que a playlist é, só o título: nenhum outro campo", () => {
    const view = toPausedView({
      ...({ description: "DESCRICAO", creatorName: "CRIADOR", slug: "slug-secreto" } as object),
      title: "Doze canções",
    } as Pick<Playlist, "title">);
    expect(view).toEqual({ kind: "paused", title: "Doze canções" });
    expect(Object.keys(view).sort()).toEqual(["kind", "title"]);
    expect(JSON.stringify(view)).not.toMatch(/DESCRICAO|CRIADOR|slug-secreto/);
  });

  it("o título é só texto, do jeito que está", () => {
    expect(toPausedView({ title: "<b>$&</b>" }).title).toBe("<b>$&</b>");
  });
});
