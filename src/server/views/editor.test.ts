import { describe, expect, it } from "vitest";
import type { Invite, Playlist, Reply, Track, TrackNote, TrackText } from "../db/schema";
import {
  epilogueReached,
  lockedUpTo,
  MAX_EDITOR_REPLIES,
  noteLockedUpTo,
  toEditorView,
  type EditorInput,
} from "./editor";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1); // 2026-12-01T00:00Z: a faixa 1 é liberada neste instante
const at = (ms: number) => new Date(ms);

/** Fuso UTC às 00:00: a faixa n é liberada em T0 + (n − 1) dias, e a revelação começa 24 h antes. */
const playlist = (over: Partial<Playlist> = {}): Playlist => ({
  id: "11111111-1111-4111-8111-111111111111",
  slug: "doze-cancoes-k7qx9m2p",
  editTokenHash: "EDIT_TOKEN_HASH",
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

const track = (position: number, over: Partial<Track> = {}): Track => ({
  id: `track-${position}`,
  playlistId: "11111111-1111-4111-8111-111111111111",
  position,
  title: `Título ${position}`,
  artist: `Artista ${position}`,
  coverUrl: `https://img.example/${position}.jpg`,
  youtubeId: `yt${position}_AAAAAAA`,
  youtubeStart: 0,
  youtubeMusic: false,
  spotifyId: null,
  linkStatus: "ok",
  linkCheckedAt: null,
  createdAt: new Date("2026-11-19T00:00:00Z"),
  updatedAt: new Date("2026-11-19T00:00:00Z"),
  ...over,
});

const input = (n: number, over: Partial<EditorInput> = {}): EditorInput => ({
  playlist: playlist(),
  tracks: Array.from({ length: n }, (_, i) => track(i + 1)),
  notes: new Map(),
  texts: new Map(),
  listenerStarts: [],
  now: at(T0),
  baseUrl: "https://sereno.example.com",
  allowShortDays: false,
  ...over,
});

describe("epílogo no editor (T76)", () => {
  const withEpilogue = (over: Partial<Playlist> = {}) =>
    playlist({ epilogue: "Obrigado por ouvir", ...over });

  it("chega no instante da posição N+1; sem faixas, não tem dia", () => {
    const view = toEditorView(input(3, { playlist: withEpilogue() }));
    expect(view.playlist.epilogue).toBe("Obrigado por ouvir");
    expect(view.playlist.epilogueReleaseAt).toBe(at(T0 + 3 * DAY).toISOString());
    expect(toEditorView(input(0, { playlist: withEpilogue() })).playlist.epilogueReleaseAt).toBe(
      null,
    );
  });

  it("calendário fixo: trava no instante em que chega, nem 1 ms antes", () => {
    const pl = withEpilogue();
    expect(epilogueReached(pl, 3, [], at(T0 + 3 * DAY - 1))).toBe(false);
    expect(epilogueReached(pl, 3, [], at(T0 + 3 * DAY))).toBe(true);
    expect(
      toEditorView(input(3, { playlist: pl, now: at(T0 + 3 * DAY) })).playlist.epilogueEditable,
    ).toBe(false);
    expect(
      toEditorView(input(3, { playlist: pl, now: at(T0 + 3 * DAY - 1) })).playlist.epilogueEditable,
    ).toBe(true);
  });

  it("modo presente: vale o ouvinte mais adiantado", () => {
    const pl = withEpilogue({ calendarMode: "per_listener" });
    const now = at(T0 + 10 * DAY);
    expect(epilogueReached(pl, 3, [], now)).toBe(false);
    expect(epilogueReached(pl, 3, [at(now.getTime() - 3 * DAY + 1)], now)).toBe(false);
    expect(
      epilogueReached(pl, 3, [at(now.getTime() - DAY), at(now.getTime() - 3 * DAY)], now),
    ).toBe(true);
  });

  it("sem epílogo, rascunho ou playlist vazia: nunca chegou", () => {
    const late = at(T0 + 30 * DAY);
    expect(epilogueReached(playlist(), 3, [], late)).toBe(false);
    expect(epilogueReached(withEpilogue({ status: "draft" }), 3, [], late)).toBe(false);
    expect(epilogueReached(withEpilogue(), 0, [], late)).toBe(false);
  });

  it("removida: não se edita", () => {
    const view = toEditorView(input(3, { playlist: withEpilogue({ status: "removed" }) }));
    expect(view.playlist.epilogueEditable).toBe(false);
  });
});

describe("toEditorView · a playlist", () => {
  it("copia os campos e monta o link público só quando publicada", () => {
    const view = toEditorView(input(1));
    expect(view.playlist).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      slug: "doze-cancoes-k7qx9m2p",
      status: "published",
      title: "Doze canções",
      description: "Uma música por dia",
      creatorName: "Ana",
      timezone: "UTC",
      releaseTime: "00:00",
      startDate: "2026-12-01",
      calendarMode: "fixed",
      dayLengthSeconds: 86_400,
      publicUrl: "https://sereno.example.com/p/doze-cancoes-k7qx9m2p",
      calendarEditable: false,
      listenerCount: 0,
      epilogue: "",
      epilogueReleaseAt: "2026-12-02T00:00:00.000Z",
      epilogueEditable: true,
      repliesEnabled: false,
      repliesBlocked: false,
      theme: "sereno",
      audience: "link",
    });
    expect(
      toEditorView(input(1, { playlist: playlist({ theme: "deserto" }) })).playlist.theme,
    ).toBe("deserto");
    for (const status of ["draft", "removed"] as const) {
      expect(
        toEditorView(input(1, { playlist: playlist({ status }) })).playlist.publicUrl,
      ).toBeNull();
    }
    // Pausada: o endereço continua o mesmo (a página diz que está pausada).
    const paused = toEditorView(input(1, { playlist: playlist({ status: "paused" }) }));
    expect(paused.playlist.status).toBe("paused");
    expect(paused.playlist.publicUrl).toBe("https://sereno.example.com/p/doze-cancoes-k7qx9m2p");
  });

  it("os limites e allowShortDays vêm da configuração", () => {
    expect(toEditorView(input(0)).limits).toEqual({
      maxTracks: 60,
      maxNote: 600,
      maxEpilogue: 600,
    });
    expect(toEditorView(input(0)).allowShortDays).toBe(false);
    expect(toEditorView(input(0, { allowShortDays: true })).allowShortDays).toBe(true);
  });

  it("calendarEditable: rascunho sempre; publicada só até a revelação da faixa 1", () => {
    const draft = playlist({ status: "draft" });
    expect(
      toEditorView(input(3, { playlist: draft, now: at(T0 + 9 * DAY) })).playlist.calendarEditable,
    ).toBe(true);
    expect(toEditorView(input(3, { now: at(T0 - 2 * DAY) })).playlist.calendarEditable).toBe(true);
    // A revelação da faixa 1 começa 24 h antes: daí o calendário já trava (T100).
    expect(toEditorView(input(3, { now: at(T0 - DAY - 1) })).playlist.calendarEditable).toBe(true);
    expect(toEditorView(input(3, { now: at(T0 - DAY) })).playlist.calendarEditable).toBe(false);
    expect(toEditorView(input(3, { now: at(T0) })).playlist.calendarEditable).toBe(false);
  });

  it("calendarEditable no modo presente: depende de haver ouvinte; listenerCount conta os inícios", () => {
    const present = playlist({ calendarMode: "per_listener" });
    const none = toEditorView(input(3, { playlist: present, now: at(T0 + 9 * DAY) }));
    expect(none.playlist).toMatchObject({ calendarEditable: true, listenerCount: 0 });
    const some = toEditorView(
      input(3, {
        playlist: present,
        listenerStarts: [at(T0), at(T0 + DAY)],
        now: at(T0 + 9 * DAY),
      }),
    );
    expect(some.playlist).toMatchObject({ calendarEditable: false, listenerCount: 2 });
  });

  it("removida: nada do calendário é editável", () => {
    const view = toEditorView(
      input(2, { playlist: playlist({ status: "removed" }), now: at(T0 - DAY) }),
    );
    expect(view.playlist.calendarEditable).toBe(false);
  });
});

describe("toEditorView · access (M9)", () => {
  it("sem `access` na entrada: aberta pelo link, sem conta, nada a guardar", () => {
    expect(toEditorView(input(1)).access).toEqual({ via: "token", owned: false, canAttach: false });
  });

  it("devolve o `access` que o serviço calculou, sem mudar nada", () => {
    for (const access of [
      { via: "token", owned: false, canAttach: true },
      { via: "token", owned: true, canAttach: false },
      { via: "owner", owned: true, canAttach: false },
    ] as const) {
      expect(toEditorView(input(1, { access })).access).toEqual(access);
    }
  });

  it("o id da conta dona não sai na view (nem em lugar nenhum do JSON)", () => {
    const owner = "9a1b2c3d-0000-4000-8000-00000000abcd";
    const view = toEditorView(
      input(2, {
        playlist: playlist({ ownerUserId: owner }),
        access: { via: "owner", owned: true, canAttach: false },
      }),
    );
    expect(JSON.stringify(view)).not.toContain(owner);
    expect(JSON.stringify(view)).not.toContain("ownerUserId");
  });
});

describe("toEditorView · as faixas", () => {
  it("sai ordenada por posição, qualquer que seja a ordem de entrada", () => {
    const tracks = [track(3), track(1), track(2)];
    expect(toEditorView(input(0, { tracks })).tracks.map((t) => t.position)).toEqual([1, 2, 3]);
  });

  it("campos, links e URLs canônicas", () => {
    const tracks = [
      track(1, { youtubeStart: 90, youtubeMusic: true, spotifyId: "4uLU6hMCjMI75M1A2tKUQC" }),
      track(2, {
        youtubeId: null,
        spotifyId: "7ouMYWpwJ422jRcDASZB7P",
        linkStatus: "broken",
        coverUrl: null,
      }),
    ];
    const [one, two] = toEditorView(input(0, { tracks })).tracks;
    expect(one).toMatchObject({
      id: "track-1",
      title: "Título 1",
      artist: "Artista 1",
      coverUrl: "https://img.example/1.jpg",
      youtube: {
        id: "yt1_AAAAAAA",
        start: 90,
        music: true,
        url: "https://music.youtube.com/watch?v=yt1_AAAAAAA&t=90",
      },
      spotify: {
        id: "4uLU6hMCjMI75M1A2tKUQC",
        url: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
      },
      linkStatus: "ok",
    });
    expect(two).toMatchObject({
      youtube: null,
      spotify: { id: "7ouMYWpwJ422jRcDASZB7P" },
      linkStatus: "broken",
      coverUrl: null,
    });
  });

  it("bilhete e textos: o original inteiro, ou vazio e null", () => {
    const note = { trackId: "track-1", body: "um bilhete qualquer" } as TrackNote;
    const text = (kind: TrackText["kind"], lang: string, body: string) =>
      ({ trackId: "track-1", kind, lang, body }) as TrackText;
    const view = toEditorView(
      input(2, {
        notes: new Map([["track-1", note]]),
        texts: new Map([
          ["track-1", [text("lyrics", "pt-BR", "letra"), text("chords", "und", "C G")]],
        ]),
      }),
    );
    expect(view.tracks[0]).toMatchObject({
      note: "um bilhete qualquer",
      lyrics: { lang: "pt-BR", body: "letra" },
      translation: null,
      chords: { body: "C G" },
    });
    expect(view.tracks[1]).toMatchObject({
      note: "",
      lyrics: null,
      translation: null,
      chords: null,
    });
  });

  it("a cifra sai sem idioma", () => {
    const chords = { trackId: "track-1", kind: "chords", lang: "und", body: "C" } as TrackText;
    const [first] = toEditorView(input(1, { texts: new Map([["track-1", [chords]]]) })).tracks;
    expect(first!.chords).toEqual({ body: "C" });
  });

  it("calendário fixo: releaseAt e fase de cada faixa", () => {
    const view = toEditorView(input(4, { now: at(T0 + DAY + 3_600_000) }));
    expect(view.tracks.map((t) => [t.releaseAt, t.phase])).toEqual([
      ["2026-12-01T00:00:00.000Z", "released"],
      ["2026-12-02T00:00:00.000Z", "released"],
      ["2026-12-03T00:00:00.000Z", "revealing"],
      ["2026-12-04T00:00:00.000Z", "locked"],
    ]);
  });

  it("modo presente: releaseAt e fase como se o ouvinte começasse agora", () => {
    const now = at(T0 + 5 * DAY + 7 * 3_600_000);
    const view = toEditorView(
      input(3, { playlist: playlist({ calendarMode: "per_listener" }), now }),
    );
    expect(view.tracks.map((t) => [t.releaseAt, t.phase])).toEqual([
      [now.toISOString(), "released"],
      [at(now.getTime() + DAY).toISOString(), "revealing"],
      [at(now.getTime() + 2 * DAY).toISOString(), "locked"],
    ]);
  });
});

describe("editable e lockedUpTo", () => {
  it("rascunho: tudo editável, mesmo com o calendário no passado", () => {
    const draft = playlist({ status: "draft" });
    const view = toEditorView(input(3, { playlist: draft, now: at(T0 + 30 * DAY) }));
    expect(view.tracks.map((t) => t.editable)).toEqual([true, true, true]);
    expect(lockedUpTo(draft, 3, [], at(T0 + 30 * DAY))).toBe(0);
  });

  it("publicada: só as que ninguém recebeu (fechada e em revelação são editáveis)", () => {
    const now = at(T0 + DAY + 3_600_000);
    const view = toEditorView(input(5, { now }));
    expect(view.tracks.map((t) => [t.phase, t.editable])).toEqual([
      ["released", false],
      ["released", false],
      ["revealing", true],
      ["locked", true],
      ["locked", true],
    ]);
    expect(lockedUpTo(playlist(), 5, [], now)).toBe(2);
  });

  it("a faixa muda de editável no instante exato da liberação", () => {
    const at2 = (ms: number) =>
      toEditorView(input(2, { now: at(ms) })).tracks.map((t) => t.editable);
    expect(at2(T0 - 1)).toEqual([true, true]);
    expect(at2(T0)).toEqual([false, true]);
    expect(at2(T0 + DAY - 1)).toEqual([false, true]);
    expect(at2(T0 + DAY)).toEqual([false, false]);
  });

  it("modo presente: vale a posição mais avançada entre todos os ouvintes", () => {
    const present = playlist({ calendarMode: "per_listener" });
    const now = at(T0 + 10 * DAY);
    // Um ouvinte novo (nenhuma além da 1ª) e um antigo (as 4 primeiras).
    const starts = [at(now.getTime() - 100), at(now.getTime() - 3 * DAY)];
    expect(lockedUpTo(present, 8, starts, now)).toBe(4);
    expect(
      toEditorView(input(8, { playlist: present, listenerStarts: starts, now })).tracks.map(
        (t) => t.editable,
      ),
    ).toEqual([false, false, false, false, true, true, true, true]);
    expect(lockedUpTo(present, 8, [], now)).toBe(0);
  });

  it("o bilhete trava antes: já na revelação, não só na liberação (D-021)", () => {
    const now = at(T0 + DAY + 3_600_000);
    const view = toEditorView(input(5, { now }));
    expect(view.tracks.map((t) => [t.phase, t.editable, t.noteEditable, t.movable])).toEqual([
      ["released", false, false, false],
      ["released", false, false, false],
      // em revelação: título e link ainda mudam, o bilhete e o lugar da faixa não (T100)
      ["revealing", true, false, false],
      ["locked", true, true, true],
      ["locked", true, true, true],
    ]);
    expect(noteLockedUpTo(playlist(), 5, [], now)).toBe(3);
    // Rascunho: só o criador vê a prévia, nada trava. Removida: tudo.
    expect(noteLockedUpTo(playlist({ status: "draft" }), 5, [], now)).toBe(0);
    expect(noteLockedUpTo(playlist({ status: "removed" }), 5, [], at(T0 - 9 * DAY))).toBe(5);
  });

  it("removida: nada é editável", () => {
    const removed = playlist({ status: "removed" });
    expect(lockedUpTo(removed, 3, [], at(T0 - DAY))).toBe(3);
    expect(
      toEditorView(input(3, { playlist: removed, now: at(T0 - DAY) })).tracks.every(
        (t) => !t.editable,
      ),
    ).toBe(true);
  });
});

describe("toEditorView · respostas ao bilhete (T78)", () => {
  const replyRow = (i: number, trackId: string): Reply => ({
    id: `reply-${i}`,
    trackId,
    body: `resposta ${i}`,
    createdAt: new Date(T0 + i * 1000),
  });

  it("sem respostas: total 0 e lista vazia; a chave e o bloqueio da instância vêm à parte", () => {
    const view = toEditorView(input(2));
    expect(view.replies).toEqual({ total: 0, items: [] });
    expect(view.playlist).toMatchObject({ repliesEnabled: false, repliesBlocked: false });
    const on = toEditorView(
      input(2, { playlist: playlist({ repliesEnabled: true }), repliesBlocked: true }),
    );
    expect(on.playlist).toMatchObject({ repliesEnabled: true, repliesBlocked: true });
  });

  it("cada resposta leva id, faixa, posição, texto e hora; a de outra playlist fica de fora", () => {
    const view = toEditorView(
      input(2, {
        replies: {
          items: [replyRow(2, "track-2"), replyRow(1, "track-1"), replyRow(3, "outra")],
          total: 3,
        },
      }),
    );
    expect(view.replies.total).toBe(3);
    expect(view.replies.items).toEqual([
      {
        id: "reply-2",
        trackId: "track-2",
        position: 2,
        body: "resposta 2",
        createdAt: new Date(T0 + 2000).toISOString(),
      },
      {
        id: "reply-1",
        trackId: "track-1",
        position: 1,
        body: "resposta 1",
        createdAt: new Date(T0 + 1000).toISOString(),
      },
    ]);
  });

  it(`leva no máximo ${MAX_EDITOR_REPLIES} respostas, e o total conta todas`, () => {
    const items = Array.from({ length: MAX_EDITOR_REPLIES + 5 }, (_, i) => replyRow(i, "track-1"));
    const view = toEditorView(input(1, { replies: { items, total: items.length } }));
    expect(view.replies.items).toHaveLength(MAX_EDITOR_REPLIES);
    expect(view.replies.total).toBe(MAX_EDITOR_REPLIES + 5);
  });
});

describe("toEditorView · invites (T128)", () => {
  const invite = (over: Partial<Invite> = {}): Invite => ({
    id: "22222222-2222-4222-8222-222222222222",
    playlistId: "11111111-1111-4111-8111-111111111111",
    code: "CODIGO_DO_CONVITE_24CHAR",
    label: "Ana",
    status: "pending",
    claimedAt: null,
    claimedUserId: null,
    claimTokenHash: null,
    listenerId: null,
    createdAt: at(T0),
    updatedAt: at(T0),
    ...over,
  });
  const view = (...items: Array<[Invite, string | null]>) =>
    toEditorView(
      input(1, { invites: items.map(([i, claimerName]) => ({ invite: i, claimerName })) }),
    );

  it("sem convites: lista vazia e o teto de 200", () => {
    expect(toEditorView(input(1)).invites).toEqual({ max: 200, items: [] });
  });

  it("o link leva o código (só quem cria o vê), o rótulo e o estado", () => {
    expect(view([invite(), null]).invites.items).toEqual([
      {
        id: "22222222-2222-4222-8222-222222222222",
        label: "Ana",
        url: "https://sereno.example.com/c/CODIGO_DO_CONVITE_24CHAR",
        status: "pending",
        claimedAt: null,
        claimedBy: null,
      },
    ]);
  });

  it("aberto por uma conta: o nome dela; por um aparelho sem conta: só `device`", () => {
    const byAccount = invite({
      status: "claimed",
      claimedAt: at(T0 + DAY),
      claimedUserId: "USER_ID_SEGREDO",
      claimTokenHash: "HASH_SEGREDO",
    });
    const byDevice = invite({
      id: "33333333-3333-4333-8333-333333333333",
      status: "claimed",
      claimedAt: at(T0 + DAY),
      claimTokenHash: "OUTRO_HASH_SEGREDO",
    });
    const { items } = view([byAccount, "Ana Souza"], [byDevice, null]).invites;
    expect(items[0]).toMatchObject({
      status: "claimed",
      claimedAt: at(T0 + DAY).toISOString(),
      claimedBy: { kind: "account", displayName: "Ana Souza" },
    });
    expect(items[1]).toMatchObject({ status: "claimed", claimedBy: { kind: "device" } });
  });

  it("nunca o hash do token, o id da conta nem o do ouvinte, em nenhum campo", () => {
    const json = JSON.stringify(
      view([
        invite({
          status: "claimed",
          claimedUserId: "USER_ID_SEGREDO",
          claimTokenHash: "HASH_SEGREDO",
          listenerId: "LISTENER_ID_SEGREDO",
        }),
        "Ana",
      ]),
    );
    for (const secret of [
      "USER_ID_SEGREDO",
      "HASH_SEGREDO",
      "LISTENER_ID_SEGREDO",
      "claimTokenHash",
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it("um convite pendente nunca diz quem abriu, mesmo com sobras de uma abertura antiga", () => {
    const { items } = view([invite({ status: "pending", claimTokenHash: "SOBRA" }), "Ana"]).invites;
    expect(items[0]!.claimedBy).toBeNull();
  });

  it("revogado depois de aberto continua mostrando quem abriu", () => {
    const { items } = view([
      invite({ status: "revoked", claimedUserId: "USER_ID_SEGREDO", claimedAt: at(T0) }),
      "Ana Souza",
    ]).invites;
    expect(items[0]).toMatchObject({
      status: "revoked",
      claimedBy: { kind: "account", displayName: "Ana Souza" },
    });
  });
});
