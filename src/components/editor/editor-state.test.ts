import { describe, expect, it } from "vitest";
import type { EditorTrack } from "@/server/views/editor";
import { TOKEN, makeTrack, makeView } from "./fixtures";
import {
  PLAYLIST,
  canMove,
  movableIds,
  initialState,
  isNewDraft,
  isSendable,
  mineEntryOf,
  dropIndex,
  moveTrack,
  moveTrackTo,
  noteTooShortToScramble,
  noteMode,
  publishBlocker,
  reducer,
  serverValue,
  trackScope,
  valueOf,
  type EditorAction,
  type EditorState,
} from "./editor-state";
import { fieldKey } from "./save-queue";

const T1 = makeTrack(1);
const T2 = makeTrack(2);
const T3 = makeTrack(3);
const titleKey = fieldKey(PLAYLIST, "title");
const noteKey = (t = T1) => fieldKey(trackScope(t.id), "note");
const none: ReadonlySet<string> = new Set();

const run = (state: EditorState, ...actions: EditorAction[]) => actions.reduce(reducer, state);

describe("serverValue e valueOf", () => {
  const view = makeView(
    [
      makeTrack(1, {
        note: "oi",
        spotify: { id: "s".repeat(22), url: "https://open.spotify.com/track/x" },
      }),
    ],
    { title: "Dezembro", description: null, creatorName: "Ana" },
  );

  it("campos da playlist; null vira vazio", () => {
    expect(serverValue(view, titleKey)).toBe("Dezembro");
    expect(serverValue(view, fieldKey(PLAYLIST, "description"))).toBe("");
    expect(serverValue(view, fieldKey(PLAYLIST, "creatorName"))).toBe("Ana");
    expect(serverValue(view, fieldKey(PLAYLIST, "startDate"))).toBe("2026-12-01");
    expect(serverValue(view, fieldKey(PLAYLIST, "releaseTime"))).toBe("08:00");
    expect(serverValue(view, fieldKey(PLAYLIST, "timezone"))).toBe("America/Sao_Paulo");
    expect(serverValue(view, fieldKey(PLAYLIST, "calendarMode"))).toBe("fixed");
  });

  it("campos da faixa; link ausente vira vazio", () => {
    const t = view.tracks[0]!;
    const scope = trackScope(t.id);
    expect(serverValue(view, fieldKey(scope, "title"))).toBe("Música 1");
    expect(serverValue(view, fieldKey(scope, "artist"))).toBe("Artista 1");
    expect(serverValue(view, fieldKey(scope, "note"))).toBe("oi");
    expect(serverValue(view, fieldKey(scope, "youtubeUrl"))).toBe(t.youtube!.url);
    expect(serverValue(view, fieldKey(scope, "spotifyUrl"))).toBe(
      "https://open.spotify.com/track/x",
    );
  });

  it("letra e tradução: o texto, sem o idioma; ausente vira vazio", () => {
    const withTexts = makeView([
      makeTrack(1, {
        lyrics: { lang: "es", body: "Hola" },
        translation: { lang: "pt", body: "Olá" },
      }),
      makeTrack(2),
    ]);
    const [a, b] = withTexts.tracks.map((t) => trackScope(t.id));
    expect(serverValue(withTexts, fieldKey(a!, "lyrics"))).toBe("Hola");
    expect(serverValue(withTexts, fieldKey(a!, "translation"))).toBe("Olá");
    expect(serverValue(withTexts, fieldKey(b!, "lyrics"))).toBe("");
    expect(serverValue(withTexts, fieldKey(b!, "translation"))).toBe("");
  });

  it("cifra: o texto; ausente vira vazio", () => {
    const view = makeView([makeTrack(1, { chords: { body: "[C]Hola" } }), makeTrack(2)]);
    const [a, b] = view.tracks.map((t) => trackScope(t.id));
    expect(serverValue(view, fieldKey(a!, "chords"))).toBe("[C]Hola");
    expect(serverValue(view, fieldKey(b!, "chords"))).toBe("");
  });

  it("faixa que não existe e campo desconhecido dão vazio, sem lançar", () => {
    expect(serverValue(view, fieldKey("track:nao-existe", "title"))).toBe("");
    expect(serverValue(view, fieldKey(trackScope(view.tracks[0]!.id), "inexistente"))).toBe("");
    expect(serverValue(view, fieldKey(PLAYLIST, "inexistente"))).toBe("");
  });

  it("valueOf prefere o rascunho", () => {
    const s = run(initialState(view), { type: "edit", key: titleKey, value: "Outro" });
    expect(valueOf(s, titleKey)).toBe("Outro");
    expect(valueOf(initialState(view), titleKey)).toBe("Dezembro");
    // Um rascunho vazio é um rascunho (a pessoa apagou o texto), não "sem rascunho".
    const cleared = run(initialState(view), { type: "edit", key: titleKey, value: "" });
    expect(valueOf(cleared, titleKey)).toBe("");
  });
});

describe("estado inicial", () => {
  it("abre a primeira faixa editável", () => {
    expect(initialState(makeView([T1, T2])).openTrackId).toBe(T1.id);
    const view = makeView([makeTrack(1, { editable: false }), T2, T3]);
    expect(initialState(view).openTrackId).toBe(T2.id);
  });

  it("sem faixa, ou sem nenhuma editável, nada fica aberto", () => {
    expect(initialState(makeView([])).openTrackId).toBeNull();
    expect(initialState(makeView([makeTrack(1, { editable: false })])).openTrackId).toBeNull();
  });
});

describe("editar, focar e sair do campo", () => {
  const base = initialState(makeView([T1], { title: "A" }));

  it("editar guarda o rascunho e limpa o erro daquele campo (só dele)", () => {
    const withErrors = run(base, {
      type: "rejected",
      keys: [titleKey, noteKey()],
      message: "travado",
    });
    const s = run(withErrors, { type: "edit", key: titleKey, value: "B" });
    expect(s.drafts[titleKey]).toBe("B");
    expect(s.errors[titleKey]).toBeUndefined();
    expect(s.errors[noteKey()]).toBe("travado");
  });

  it("sair do campo com o valor igual ao do servidor descarta o rascunho", () => {
    const s = run(
      base,
      { type: "focus", key: titleKey },
      { type: "edit", key: titleKey, value: "A" },
      { type: "blur", key: titleKey },
    );
    expect(s.drafts).toEqual({});
    expect(s.focused).toBeNull();
  });

  it("sair do campo com valor diferente mantém o rascunho (falta confirmar)", () => {
    const s = run(
      base,
      { type: "focus", key: titleKey },
      { type: "edit", key: titleKey, value: "B" },
      { type: "blur", key: titleKey },
    );
    expect(s.drafts).toEqual({ [titleKey]: "B" });
    expect(s.focused).toBeNull();
  });

  it("o blur de um campo não tira o foco de outro", () => {
    const s = run(base, { type: "focus", key: noteKey() }, { type: "blur", key: titleKey });
    expect(s.focused).toBe(noteKey());
  });

  it("sair de uma data ou hora incompleta descarta o rascunho: a tela volta ao valor do servidor", () => {
    const start = fieldKey(PLAYLIST, "startDate");
    const time = fieldKey(PLAYLIST, "releaseTime");
    for (const [key, partial] of [
      [start, ""],
      [start, "2026-12"],
      [time, ""],
      [time, "8:00"],
    ] as const) {
      const s = run(
        base,
        { type: "focus", key },
        { type: "edit", key, value: partial },
        { type: "blur", key },
      );
      expect(s.drafts, `${key}=${partial}`).toEqual({});
      expect(valueOf(s, key)).toBe(serverValue(base.view, key));
    }
  });

  it("sem rascunho, blur não muda nada (mesmo objeto)", () => {
    expect(reducer(base, { type: "blur", key: titleKey })).toBe(base);
  });

  it("clearError só mexe se houver erro", () => {
    expect(reducer(base, { type: "clearError", key: titleKey })).toBe(base);
    const s = run(
      base,
      { type: "rejected", keys: [titleKey], message: "x" },
      { type: "clearError", key: titleKey },
    );
    expect(s.errors).toEqual({});
  });
});

describe("chegada de uma view nova", () => {
  const base = run(initialState(makeView([T1, T2], { title: "A" })), {
    type: "edit",
    key: titleKey,
    value: "Abc",
  });
  const fresh = makeView([T1, T2], { title: "Ab" });

  it("troca os dados do servidor", () => {
    const s = reducer(initialState(makeView([T1])), { type: "view", view: fresh, pending: none });
    expect(s.view).toBe(fresh);
  });

  it("o rascunho que ainda tem algo a mandar é mantido (a resposta é de um pedido mais velho)", () => {
    const s = reducer(base, { type: "view", view: fresh, pending: new Set([titleKey]) });
    expect(s.drafts[titleKey]).toBe("Abc");
  });

  it("o rascunho confirmado some e a tela passa a mostrar o valor do servidor", () => {
    const s = reducer(base, { type: "view", view: fresh, pending: none });
    expect(s.drafts).toEqual({});
    expect(valueOf(s, titleKey)).toBe("Ab");
  });

  it("o campo com foco nunca é trocado, nem confirmado (o servidor pode ter aparado o texto)", () => {
    const s = run(
      base,
      { type: "focus", key: titleKey },
      { type: "view", view: makeView([T1, T2], { title: "Abc" }), pending: none },
    );
    expect(s.drafts[titleKey]).toBe("Abc");
  });

  it("só os rascunhos pendentes ou com foco sobrevivem; os outros caem", () => {
    const s = run(
      base,
      { type: "edit", key: noteKey(), value: "bilhete" },
      { type: "edit", key: noteKey(T2), value: "outro" },
      { type: "view", view: fresh, pending: new Set([noteKey(T2)]) },
    );
    expect(Object.keys(s.drafts)).toEqual([noteKey(T2)]);
  });

  it("a faixa aberta que sumiu fecha; a que continua fica aberta", () => {
    const open = run(initialState(makeView([T1, T2])), { type: "open", id: T2.id });
    expect(
      reducer(open, { type: "view", view: makeView([T1]), pending: none }).openTrackId,
    ).toBeNull();
    expect(
      reducer(open, { type: "view", view: makeView([T2, T1]), pending: none }).openTrackId,
    ).toBe(T2.id);
  });

  it("os erros dos campos não somem com a view", () => {
    const withError = reducer(base, { type: "rejected", keys: [noteKey()], message: "x" });
    expect(reducer(withError, { type: "view", view: fresh, pending: none }).errors[noteKey()]).toBe(
      "x",
    );
  });
});

describe("erros de campos que a view nova mostra travados (T110)", () => {
  const keyOf = (track: EditorTrack, field: string) => fieldKey(trackScope(track.id), field);
  const rejected = (keys: string[]) =>
    reducer(initialState(makeView([T1, T2])), { type: "rejected", keys, message: "recusado" });

  it("a faixa que foi liberada perde os erros dos campos que não se editam mais", () => {
    const released = makeTrack(1, { editable: false, noteEditable: false, phase: "released" });
    const withErrors = rejected([
      keyOf(T1, "title"),
      keyOf(T1, "note"),
      keyOf(T1, "youtubeUrl"),
      keyOf(T1, "remove"),
      keyOf(T2, "title"),
    ]);
    const s = reducer(withErrors, { type: "view", view: makeView([released, T2]), pending: none });
    // sobra só o da faixa 2, que continua editável; o cartão da 1 já diz que está travada
    expect(Object.keys(s.errors)).toEqual([keyOf(T2, "title")]);
  });

  it("o bilhete em revelação perde o erro do bilhete, do mover e do remover, e mantém o do título", () => {
    const revealing = makeTrack(1, { noteEditable: false, phase: "revealing" });
    const withErrors = rejected([
      keyOf(T1, "note"),
      keyOf(T1, "move"),
      keyOf(T1, "remove"),
      keyOf(T1, "title"),
    ]);
    const s = reducer(withErrors, { type: "view", view: makeView([revealing, T2]), pending: none });
    expect(Object.keys(s.errors)).toEqual([keyOf(T1, "title")]);
  });

  it("a recusa que chega depois de a view já mostrar o campo travado também não fica", () => {
    const released = makeTrack(1, { editable: false, noteEditable: false, phase: "released" });
    const s = reducer(initialState(makeView([released, T2])), {
      type: "rejected",
      keys: [keyOf(T1, "note")],
      message: "recusado",
    });
    expect(s.errors).toEqual({});
  });

  it("a letra, a tradução e as cifras seguem editáveis e guardam o erro", () => {
    const released = makeTrack(1, { editable: false, noteEditable: false, phase: "released" });
    const withErrors = rejected([keyOf(T1, "lyrics"), keyOf(T1, "chords")]);
    const s = reducer(withErrors, { type: "view", view: makeView([released, T2]), pending: none });
    expect(Object.keys(s.errors).sort()).toEqual([keyOf(T1, "chords"), keyOf(T1, "lyrics")]);
  });
});

describe("recusa do servidor", () => {
  it("descarta o rascunho (a tela volta ao valor do servidor) e guarda a mensagem em cada campo", () => {
    const s = run(
      initialState(makeView([T1])),
      { type: "edit", key: noteKey(), value: "novo" },
      { type: "edit", key: titleKey, value: "x" },
      { type: "rejected", keys: [noteKey()], message: "Esta faixa já foi liberada." },
    );
    expect(s.drafts).toEqual({ [titleKey]: "x" });
    expect(s.errors).toEqual({ [noteKey()]: "Esta faixa já foi liberada." });
    expect(valueOf(s, noteKey())).toBe("");
  });
});

describe("abrir faixas", () => {
  it("open troca a faixa aberta ou fecha (null)", () => {
    const s = initialState(makeView([T1, T2]));
    expect(reducer(s, { type: "open", id: T2.id }).openTrackId).toBe(T2.id);
    expect(reducer(s, { type: "open", id: null }).openTrackId).toBeNull();
  });
});

describe("mover faixas", () => {
  it("troca com a vizinha, e cada posição guarda a sua data e a sua fase", () => {
    const tracks = [
      makeTrack(1, { releaseAt: "A", phase: "released" }),
      makeTrack(2, { releaseAt: "B", phase: "revealing" }),
      makeTrack(3, { releaseAt: "C", phase: "locked" }),
    ];
    const moved = moveTrack(tracks, tracks[0]!.id, 1)!;
    expect(moved.map((t) => t.title)).toEqual(["Música 2", "Música 1", "Música 3"]);
    expect(moved.map((t) => t.position)).toEqual([1, 2, 3]);
    expect(moved.map((t) => t.releaseAt)).toEqual(["A", "B", "C"]);
    expect(moved.map((t) => t.phase)).toEqual(["released", "revealing", "locked"]);
  });

  it("não move a primeira para cima nem a última para baixo", () => {
    const tracks = [T1, T2, T3];
    expect(moveTrack(tracks, T1.id, -1)).toBeNull();
    expect(moveTrack(tracks, T3.id, 1)).toBeNull();
    expect(canMove(tracks, T1.id, -1)).toBe(false);
    expect(canMove(tracks, T2.id, -1)).toBe(true);
    expect(canMove(tracks, T2.id, 1)).toBe(true);
  });

  it("a editável não passa por cima de uma travada, e a travada não se move", () => {
    const tracks = [makeTrack(1, { editable: false }), T2, T3];
    expect(moveTrack(tracks, T2.id, -1)).toBeNull();
    expect(moveTrack(tracks, tracks[0]!.id, 1)).toBeNull();
    expect(moveTrack(tracks, T3.id, -1)!.map((t) => t.id)).toEqual([tracks[0]!.id, T3.id, T2.id]);
  });

  it("moveTrackTo leva para qualquer lugar e renumera as posições", () => {
    const tracks = [
      makeTrack(1, { releaseAt: "A" }),
      makeTrack(2, { releaseAt: "B" }),
      makeTrack(3, { releaseAt: "C" }),
      makeTrack(4, { releaseAt: "D" }),
    ];
    const down = moveTrackTo(tracks, tracks[0]!.id, 3)!;
    expect(down.map((t) => t.title)).toEqual(["Música 2", "Música 3", "Música 4", "Música 1"]);
    expect(down.map((t) => t.position)).toEqual([1, 2, 3, 4]);
    expect(down.map((t) => t.releaseAt)).toEqual(["A", "B", "C", "D"]);
    const up = moveTrackTo(tracks, tracks[3]!.id, 1)!;
    expect(up.map((t) => t.title)).toEqual(["Música 1", "Música 4", "Música 2", "Música 3"]);
  });

  it("moveTrackTo: no mesmo lugar ou fora da lista, ajusta ou não faz nada", () => {
    const tracks = [T1, T2, T3];
    expect(moveTrackTo(tracks, T2.id, 1)).toBeNull();
    expect(moveTrackTo(tracks, T1.id, -5)).toBeNull();
    expect(moveTrackTo(tracks, T1.id, 99)!.map((t) => t.id)).toEqual([T2.id, T3.id, T1.id]);
  });

  it("moveTrackTo: para antes da travada que está no caminho", () => {
    const locked = makeTrack(1, { editable: false });
    const a = makeTrack(2);
    const b = makeTrack(3);
    const c = makeTrack(4);
    expect(moveTrackTo([locked, a, b, c], c.id, 0)!.map((t) => t.id)).toEqual([
      locked.id,
      c.id,
      a.id,
      b.id,
    ]);
    // travada no meio: a de baixo não passa dela
    const mid = makeTrack(3, { editable: false });
    expect(moveTrackTo([a, b, mid, c], a.id, 3)!.map((t) => t.id)).toEqual([
      b.id,
      a.id,
      mid.id,
      c.id,
    ]);
    expect(moveTrackTo([locked, a], locked.id, 1)).toBeNull();
  });

  it("dropIndex conta as outras faixas acima do ponteiro", () => {
    expect(dropIndex([50, 150, 250], 0)).toBe(0);
    expect(dropIndex([50, 150, 250], 100)).toBe(1);
    expect(dropIndex([50, 150, 250], 300)).toBe(3);
    expect(dropIndex([], 10)).toBe(0);
  });

  it("id desconhecido não faz nada", () => {
    expect(moveTrack([T1, T2], "nao-existe", 1)).toBeNull();
  });

  it("o reducer aplica o movimento e ignora o que não dá", () => {
    const s = initialState(makeView([T1, T2]));
    expect(reducer(s, { type: "moveTo", id: T1.id, to: 1 }).view.tracks.map((t) => t.id)).toEqual([
      T2.id,
      T1.id,
    ]);
    expect(reducer(s, { type: "moveTo", id: T1.id, to: 0 })).toBe(s);
  });

  it("não altera o array original", () => {
    const tracks = [T1, T2];
    moveTrack(tracks, T1.id, 1);
    expect(tracks.map((t) => t.id)).toEqual([T1.id, T2.id]);
  });

  it("movableIds: só as que se movem, na ordem atual", () => {
    expect(movableIds([makeTrack(1, { editable: false }), T3, T2])).toEqual([T3.id, T2.id]);
  });

  it("faixa em revelação não se move e as outras não passam por cima dela (T100)", () => {
    const released = makeTrack(1, { editable: false, noteEditable: false });
    const revealing = makeTrack(2, { noteEditable: false }); // título editável, lugar não
    const a = makeTrack(3);
    const b = makeTrack(4);
    const tracks = [released, revealing, a, b];
    expect(moveTrackTo(tracks, revealing.id, 3)).toBeNull();
    expect(moveTrackTo(tracks, a.id, 0)).toBeNull(); // a barreira é a faixa em revelação
    expect(moveTrackTo(tracks, a.id, 3)!.map((t) => t.id)).toEqual([
      released.id,
      revealing.id,
      b.id,
      a.id,
    ]);
    expect(movableIds(tracks)).toEqual([a.id, b.id]);
  });
});

describe("isSendable", () => {
  const start = fieldKey(PLAYLIST, "startDate");
  const time = fieldKey(PLAYLIST, "releaseTime");

  it("data: só completa e entre os anos 2000 e 2999", () => {
    expect(isSendable(start, "2026-12-01")).toBe(true);
    expect(isSendable(start, "2000-01-01")).toBe(true);
    expect(isSendable(start, "2999-12-31")).toBe(true);
    for (const bad of ["", "2026-12", "1999-12-31", "3000-01-01", "0002-01-01", "ontem"]) {
      expect(isSendable(start, bad), bad).toBe(false);
    }
  });

  it("horário: HH:mm válido", () => {
    expect(isSendable(time, "08:00")).toBe(true);
    expect(isSendable(time, "23:59")).toBe(true);
    for (const bad of ["", "8:00", "24:00", "12:60", "12:00:00"]) {
      expect(isSendable(time, bad), bad).toBe(false);
    }
  });

  it("os outros campos (inclusive vazios) seguem para o servidor", () => {
    expect(isSendable(titleKey, "")).toBe(true);
    expect(isSendable(noteKey(), "")).toBe(true);
  });
});

describe("publishBlocker", () => {
  it("pede título e pelo menos uma faixa", () => {
    expect(publishBlocker(makeView([T1], { title: "  " }))).toBe("title");
    expect(publishBlocker(makeView([], { title: "Dez" }))).toBe("tracks");
    expect(publishBlocker(makeView([], { title: "" }))).toBe("title");
    expect(publishBlocker(makeView([T1], { title: "Dez" }))).toBeNull();
  });
});

describe("bilhete curto (D-003, D-019)", () => {
  it("o modo é o que o servidor vai usar: palavras, letras ou nada; em branco não tem modo", () => {
    expect(noteMode("")).toBeNull();
    expect(noteMode("   \n")).toBeNull();
    expect(noteMode("Que dezembro comece bem devagar.")).toBe("words");
    expect(noteMode("  uma   frase,\ncom quebra  no meio")).toBe("words");
    expect(noteMode("Que dezembro comece devagar.")).toBe("letters"); // 4 palavras (D-021)
    expect(noteMode("Boa viagem, amiga")).toBe("letters");
    expect(noteMode("Saudade.")).toBe("letters");
  });

  it("curto demais (menos de 5 letras) ou só de peças iguais só aparece na hora; o resto não avisa", () => {
    expect(noteTooShortToScramble("")).toBe(false);
    expect(noteTooShortToScramble("   ")).toBe(false);
    expect(noteTooShortToScramble("Oi")).toBe(true);
    expect(noteTooShortToScramble("Sim")).toBe(true);
    expect(noteTooShortToScramble("aaaa")).toBe(true);
    expect(noteTooShortToScramble("Oi!!")).toBe(true);
    expect(noteTooShortToScramble("Saudade.")).toBe(false);
    expect(noteTooShortToScramble("Boa viagem")).toBe(false);
  });
});

describe("mineEntryOf", () => {
  const now = new Date("2026-10-29T12:00:00Z");

  it("rascunho: não publicada, com o caminho de edição", () => {
    expect(mineEntryOf(makeView([T1], { title: "Dez" }), TOKEN, now)).toEqual({
      title: "Dez",
      slug: "rascunho-k7qx9m2p",
      editUrl: `/e/${TOKEN}`,
      published: false,
      updatedAt: "2026-10-29T12:00:00.000Z",
    });
  });

  it("publicada: published verdadeiro", () => {
    const view = makeView([T1], { status: "published", slug: "dezembro-k7qx9m2p" });
    expect(mineEntryOf(view, TOKEN, now)).toMatchObject({
      published: true,
      slug: "dezembro-k7qx9m2p",
    });
  });

  it("pausada já foi publicada: published verdadeiro, com o slug (a página existe)", () => {
    const view = makeView([T1], { status: "paused", slug: "dezembro-k7qx9m2p" });
    expect(mineEntryOf(view, TOKEN, now)).toMatchObject({
      published: true,
      slug: "dezembro-k7qx9m2p",
    });
  });

  it("removida: não grava nada (a lista fica como estava)", () => {
    expect(mineEntryOf(makeView([T1], { status: "removed" }), TOKEN, now)).toBeNull();
  });

  it("a chave que não é um token de edição (o id da playlist, para o dono) não grava nada (M9)", () => {
    const view = makeView([T1], { title: "Dez" });
    const id = view.playlist.id;
    expect(mineEntryOf(view, id, now)).toBeNull();
    expect(mineEntryOf(view, TOKEN.slice(0, 23), now)).toBeNull();
    expect(mineEntryOf(view, `${TOKEN}x`, now)).toBeNull();
    expect(mineEntryOf(view, "", now)).toBeNull();
    expect(mineEntryOf(view, TOKEN, now)).not.toBeNull();
  });
});

describe("isNewDraft (T87)", () => {
  it("só o rascunho sem título e sem faixas", () => {
    expect(isNewDraft(makeView([]))).toBe(true);
  });

  it("título, faixa ou outro estado tiram a condição", () => {
    expect(isNewDraft(makeView([], { title: "Dez" }))).toBe(false);
    expect(isNewDraft(makeView([makeTrack(1)]))).toBe(false);
    expect(isNewDraft(makeView([], { status: "published" }))).toBe(false);
    expect(isNewDraft(makeView([], { status: "removed" }))).toBe(false);
  });
});

describe("initialState e as faixas abertas (T91)", () => {
  it("rascunho: abre a primeira faixa editável", () => {
    expect(initialState(makeView([T1, T2])).openTrackId).toBe(T1.id);
  });

  it("publicada: todas as faixas começam recolhidas", () => {
    expect(initialState(makeView([T1, T2], { status: "published" })).openTrackId).toBeNull();
  });
});
