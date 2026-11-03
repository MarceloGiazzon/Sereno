import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getDictionary } from "@/i18n";
import type { EditorTrack, EditorView } from "@/server/views/editor";
import { createListenerFormat } from "../listener/format";
import { AddTrack } from "./AddTrack";
import { editorApi } from "./api";
import { EditorContext, type EditorContextValue } from "./EditorContext";
import { initialState, reducer, trackScope, valueOf, type EditorAction } from "./editor-state";
import { TOKEN, makeTrack, makeView } from "./fixtures";
import { makeT, pickEditorMessages } from "./messages";
import { createSaveQueue, fieldKey } from "./save-queue";
import { PlaylistForm } from "./PlaylistForm";
import { ThemePicker } from "./ThemePicker";
import { TrackEditor } from "./TrackEditor";
import { TrackList } from "./TrackList";
import { TrackRow } from "./TrackRow";

// `TrackEditor` e `AddTrack` dentro de um contexto montado à mão: dá para ver faixas que o editor não abre
// sozinho (a liberada) e os erros que o servidor devolve.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

const t = makeT(pickEditorMessages(getDictionary("pt-BR")));
const NOW = "2026-12-01T00:00:00.000Z";

function context(
  view: EditorView,
  options: {
    errors?: Record<string, string>;
    drafts?: Record<string, string>;
    readOnly?: boolean;
    /** Como depois da hidratação: os nomes dos idiomas saem do `Intl`, não o código. */
    hydrated?: boolean;
    /** Cada `bind` pedido, com o `encode` que a faixa passou. */
    binds?: { field: string; encode?: (value: string) => unknown }[];
  } = {},
): EditorContextValue {
  let state = { ...initialState(view), errors: options.errors ?? {}, drafts: options.drafts ?? {} };
  const dispatch = (action: EditorAction) => void (state = reducer(state, action));
  const queue = createSaveQueue<EditorView>({
    send: async () => ({ ok: false, status: 0, code: "X", message: "" }),
    onEvent: () => {},
  });
  return {
    t,
    token: TOKEN,
    editUrl: `http://x/e/${TOKEN}`,
    state,
    dispatch,
    snapshot: queue.getSnapshot(),
    queue,
    api: editorApi(TOKEN, async () => new Response("{}")),
    format: options.hydrated ? createListenerFormat("pt-BR", "America/Sao_Paulo", NOW) : null,
    readOnly: options.readOnly ?? false,
    locale: "pt-BR",
    bind: (scope, field, encode) => {
      options.binds?.push({ field, encode });
      const key = fieldKey(scope, field);
      return {
        value: valueOf(state, key),
        error: state.errors[key],
        onChange: () => {},
        onFocus: () => {},
        onBlur: () => {},
      };
    },
  };
}

const renderTrack = (
  view: EditorView,
  track: EditorTrack,
  options?: Parameters<typeof context>[1],
) =>
  renderToStaticMarkup(
    createElement(
      EditorContext.Provider,
      { value: context(view, options) },
      createElement(TrackEditor, { track }),
    ),
  );

const S = "s".repeat(22);
const both = {
  youtube: makeTrack(1).youtube,
  spotify: { id: S, url: `https://open.spotify.com/track/${S}` },
};

describe("faixa aberta e liberada", () => {
  const locked = makeTrack(1, { editable: false, note: "Um bilhete com várias palavras." });
  const view = makeView([locked, makeTrack(2)], { status: "published", title: "Dez" });
  const html = renderTrack(view, locked);

  it("explica por que está travada", () => {
    expect(html).toContain("Esta faixa já chegou a quem ouve");
  });

  it("título, artista e bilhete desabilitados", () => {
    for (const field of ["title", "artist", "note"]) {
      expect(html).toMatch(new RegExp(`id="t-${locked.id}-${field}"[^>]*disabled=""`));
    }
  });

  it("sem mover nem remover; só o botão de recolher", () => {
    expect(html).not.toContain("Mover para");
    expect(html).not.toContain("Remover faixa");
    expect(html).toContain("Recolher o dia 1");
  });

  it("não avisa de bilhete curto numa faixa que não muda mais", () => {
    const short = makeTrack(1, { editable: false, note: "Oi" });
    expect(renderTrack(makeView([short], { status: "published" }), short)).not.toContain(
      "Com menos de 3 palavras",
    );
  });

  it("sem 'Trocar', sem 'Remover' nem campo para o outro link", () => {
    expect(html).not.toContain("Trocar");
    expect(html).not.toContain(">Remover<");
    expect(html).not.toContain("Link do Spotify");
    expect(html).toContain("www.youtube.com/watch?v=");
  });
});

describe("faixa aberta e editável", () => {
  const track = makeTrack(2, { ...both });
  const view = makeView([makeTrack(1), track, makeTrack(3)]);

  it("com os dois links: duas prévias, cada uma com 'Trocar' e 'Remover'", () => {
    const html = renderTrack(view, track);
    expect(html.match(/class="link-preview"/g)).toHaveLength(2);
    expect(html.match(/>Trocar</g)).toHaveLength(2);
    expect(html.match(/>Remover</g)).toHaveLength(2);
    expect(html).toContain(">YouTube<");
    expect(html).toContain(">Spotify<");
    expect(html.split("<details")[0]).not.toContain("(opcional)"); // a letra é que é opcional
  });

  it("com um link só: 'Trocar' mas não 'Remover' (a faixa precisa de um link)", () => {
    const only = makeTrack(2);
    const html = renderTrack(makeView([makeTrack(1), only]), only);
    expect(html.match(/>Trocar</g)).toHaveLength(1);
    expect(html).not.toContain(">Remover<");
    expect(html).toContain("Link do Spotify");
    expect(html).toContain("Com os dois links, quem ouve escolhe onde tocar.");
  });

  it("só com Spotify: o campo para colar é o do YouTube", () => {
    const sp = makeTrack(2, { youtube: null, spotify: both.spotify });
    const html = renderTrack(makeView([makeTrack(1), sp]), sp);
    expect(html).toContain("Link do YouTube");
    expect(html).toContain(">Spotify<");
    expect(html).not.toContain("Link do Spotify");
  });

  it("YouTube Music aparece como tal", () => {
    const music = makeTrack(2, { youtube: { ...makeTrack(2).youtube!, music: true } });
    expect(renderTrack(makeView([makeTrack(1), music]), music)).toContain(">YouTube Music<");
  });

  it("a do meio pode subir e descer; a primeira só desce; a última só sobe", () => {
    const [a, b, c] = view.tracks;
    const up = (html: string) =>
      /aria-label="Mover para cima"[^>]*disabled=""|disabled=""[^>]*aria-label="Mover para cima"/.test(
        html,
      );
    const down = (html: string) =>
      /aria-label="Mover para baixo"[^>]*disabled=""|disabled=""[^>]*aria-label="Mover para baixo"/.test(
        html,
      );
    expect([up(renderTrack(view, b!)), down(renderTrack(view, b!))]).toEqual([false, false]);
    expect([up(renderTrack(view, a!)), down(renderTrack(view, a!))]).toEqual([true, false]);
    expect([up(renderTrack(view, c!)), down(renderTrack(view, c!))]).toEqual([false, true]);
  });

  it("bilhete curto demais avisa que só aparece na hora (D-003); os outros, não", () => {
    const warn = "Com menos de 5 letras (ou só letras iguais) o bilhete não se embaralha";
    for (const note of ["Oi", "Sim", "aaaa", "Oi!!"]) {
      const short = makeTrack(2, { note });
      expect(renderTrack(makeView([short]), short), note).toContain(warn);
    }
    for (const note of ["", "Saudade.", "Boa viagem, amiga.", "Que dezembro comece devagar"]) {
      const fine = makeTrack(2, { note });
      expect(renderTrack(makeView([fine]), fine), note).not.toContain(warn);
    }
  });

  it("com menos de 5 palavras e letras de sobra, avisa que o bilhete se embaralha por letras (D-019)", () => {
    const info = "se embaralha por letras";
    for (const note of [
      "Saudade.",
      "Boa viagem",
      "Boa viagem, amiga.",
      "Que dezembro comece devagar",
    ]) {
      const track = makeTrack(2, { note });
      expect(renderTrack(makeView([track]), track), note).toContain(info);
    }
    for (const note of ["", "Oi", "Que dezembro comece bem devagar"]) {
      const track = makeTrack(2, { note });
      expect(renderTrack(makeView([track]), track), note).not.toContain(info);
    }
  });

  it("bilhete já em revelação: campo desabilitado e o porquê no lugar da dica (D-021)", () => {
    const revealing = makeTrack(2, {
      note: "Um bilhete com várias palavras aqui.",
      noteEditable: false,
    });
    const html = renderTrack(makeView([revealing]), revealing);
    expect(html).toContain("Já está aparecendo embaralhado para quem ouve: não pode mais mudar.");
    expect(html).not.toContain("Aparece embaralhado 24 h antes");
    expect(html).toMatch(/<textarea[^>]*id="t-[^"]*-note"[^>]*disabled=""/);
    const open = makeTrack(2, { note: "Um bilhete com várias palavras aqui." });
    expect(renderTrack(makeView([open]), open)).not.toMatch(
      /<textarea[^>]*id="t-[^"]*-note"[^>]*disabled=""/,
    );
  });

  it("faixa em revelação: sem alça de arrastar, sem ↑ ↓ nem remover, e a dica diz por quê (T100)", () => {
    const released = makeTrack(1, { editable: false, noteEditable: false });
    const revealing = makeTrack(2, { noteEditable: false });
    const closed = makeTrack(3);
    const closedToo = makeTrack(4);
    const view = makeView([released, revealing, closed, closedToo]);
    expect(revealing.movable).toBe(false);

    const html = renderTrack(view, revealing);
    expect(html).not.toContain("data-drag-handle");
    expect(html).not.toContain('aria-label="Remover faixa"');
    expect(html).not.toContain("track-editor__actions");
    expect(html).toContain("O bilhete já está se revelando: a faixa não muda de lugar nem sai.");
    // título e link seguem editáveis: só o lugar e a saída travam
    expect(html).not.toMatch(/<input[^>]*id="t-[^"]*-title"[^>]*disabled=""/);

    // uma faixa fechada, ao lado, continua com tudo
    const open = renderTrack(view, closed);
    expect(open).toContain("data-drag-handle");
    expect(open).toContain('aria-label="Remover faixa"');
    expect(open).not.toContain("O bilhete já está se revelando");
  });

  it("o aviso olha o que está sendo digitado, não só o que o servidor guardou", () => {
    const saved = makeTrack(2, { note: "Um bilhete com várias palavras." });
    const key = fieldKey(trackScope(saved.id), "note");
    expect(renderTrack(makeView([saved]), saved, { drafts: { [key]: "Oi" } })).toContain(
      "Com menos de 5 letras",
    );
    expect(renderTrack(makeView([saved]), saved, { drafts: { [key]: "Boa noite" } })).toContain(
      "se embaralha por letras",
    );
  });

  it("o contador acompanha o rascunho e usa o limite da view", () => {
    const saved = makeTrack(2, { note: "abc" });
    const key = fieldKey(trackScope(saved.id), "note");
    const html = renderTrack(
      { ...makeView([saved]), limits: { maxTracks: 60, maxNote: 600, maxEpilogue: 600 } },
      saved,
      { drafts: { [key]: "abcdef" } },
    );
    expect(html).toContain("6 / 600");
    expect(html).toContain('maxLength="600"');
  });

  it("os erros de mover e de remover aparecem na faixa", () => {
    const scope = trackScope(track.id);
    const move = renderTrack(view, track, {
      errors: { [fieldKey(scope, "move")]: "Não deu para mover." },
    });
    expect(move).toMatch(/role="alert"[^>]*>Não deu para mover\./);
    const remove = renderTrack(view, track, {
      errors: { [fieldKey(scope, "remove")]: "Não deu para remover." },
    });
    expect(remove).toContain("Não deu para remover.");
  });

  it("erro de um campo aparece junto dele e marca o campo", () => {
    const scope = trackScope(track.id);
    const html = renderTrack(view, track, {
      errors: { [fieldKey(scope, "title")]: "Título longo demais." },
    });
    expect(html).toMatch(new RegExp(`id="t-${track.id}-title"[^>]*aria-invalid="true"`));
    expect(html).toContain("Título longo demais.");
  });

  it("erro do link aparece junto do link", () => {
    const scope = trackScope(track.id);
    const html = renderTrack(view, track, {
      errors: { [fieldKey(scope, "spotifyUrl")]: "Não consegui abrir esse link." },
    });
    expect(html).toContain("Não consegui abrir esse link.");
  });
});

describe("AddTrack", () => {
  const render = (view: EditorView) =>
    renderToStaticMarkup(
      createElement(EditorContext.Provider, { value: context(view) }, createElement(AddTrack)),
    );

  it("o botão só habilita com um link reconhecido (vazio, nunca)", () => {
    const html = render(makeView([makeTrack(1)]));
    expect(html).toContain("Adicionar o dia 2");
    expect(html).toMatch(/type="submit"[^>]*disabled=""|disabled=""[^>]*type="submit"/);
  });

  it("na 60ª faixa o campo e o botão travam, com o motivo", () => {
    const full = makeView(Array.from({ length: 60 }, (_, i) => makeTrack(i + 1)));
    const html = render(full);
    expect(html).toContain("Esta playlist já tem o máximo de 60 faixas.");
    expect(html).toMatch(/id="new-link"[^>]*disabled=""/);
  });

  it("com 59 faixas ainda dá para adicionar", () => {
    const almost = makeView(Array.from({ length: 59 }, (_, i) => makeTrack(i + 1)));
    const html = render(almost);
    expect(html).not.toContain("máximo de");
    expect(html).not.toMatch(/id="new-link"[^>]*disabled=""/);
    expect(html).toContain("Adicionar o dia 60");
  });
});

describe("letra e tradução", () => {
  const body = "Cuando calienta el sol";
  /** O `<option>` marcado de um `<select>`, ou `undefined` se nenhum. */
  const selected = (html: string, id: string) => {
    const select = new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1];
    return /<option value="([^"]*)"[^>]*selected=""/.exec(select ?? "")?.[1];
  };
  const optionTag = (html: string, id: string, value: string) => {
    const select = new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1];
    return new RegExp(`<option value="${value}"[^>]*>`).exec(select ?? "")?.[0];
  };
  const textarea = (html: string, id: string) =>
    new RegExp(`<textarea[^>]*id="${id}"[^>]*>([^<]*)</textarea>`).exec(html);

  const track = makeTrack(2);
  const open = (over: Partial<EditorTrack> = {}, options?: Parameters<typeof context>[1]) => {
    const t2 = { ...track, ...over };
    return renderTrack(makeView([makeTrack(1), t2]), t2, options);
  };
  const ids = (id: string) => ({
    lang: `t-${id}-lyrics-lang`,
    tlang: `t-${id}-translation-lang`,
    lyrics: `t-${id}-lyrics`,
    translation: `t-${id}-translation`,
    chords: `t-${id}-chords`,
  });

  it("é uma seção recolhida, '(opcional)', como no protótipo", () => {
    const html = open();
    expect(html).toContain('<details class="disclosure disclosure--field">');
    expect(html).not.toMatch(/<details[^>]*open/);
    expect(html).toContain("Letra, tradução e cifra");
    expect(html).toContain("Idioma original");
    expect(html).toContain("Tradução para");
    expect(html).toContain("Publique só letras que você tem direito de compartilhar.");
  });

  it("sem texto: o idioma da interface, nenhuma tradução e nenhum campo de tradução", () => {
    const html = open();
    const f = ids(track.id);
    expect(selected(html, f.lang)).toBe("pt");
    expect(selected(html, f.tlang)).toBe("");
    expect(textarea(html, f.lyrics)?.[1]).toBe("");
    expect(textarea(html, f.translation)).toBeNull();
    expect(html).toContain('placeholder="Cole a letra aqui"');
    expect(html).toContain(`lang="pt"`);
  });

  it("antes da hidratação o idioma aparece como código; depois, pelo nome (Intl.DisplayNames)", () => {
    const f = ids(track.id);
    const before = open();
    expect(before).toMatch(/<option value="es"[^>]*>ES<\/option>/);
    const after = open({}, { hydrated: true });
    expect(after).toMatch(/<option value="pt"[^>]*>Português<\/option>/);
    expect(after).toMatch(/<option value="es"[^>]*>Espanhol<\/option>/);
    expect(after).toMatch(/<option value="en"[^>]*>Inglês<\/option>/);
    expect(after).toMatch(/<option value=""[^>]*>Nenhuma<\/option>/);
    expect(selected(after, f.lang)).toBe("pt");
  });

  it("com texto guardado: mostra o texto, o idioma e o campo da tradução", () => {
    const html = open({
      lyrics: { lang: "es", body },
      translation: { lang: "pt-BR", body: "Quando o sol esquenta" },
    });
    const f = ids(track.id);
    expect(textarea(html, f.lyrics)?.[1]).toBe(body);
    expect(textarea(html, f.translation)?.[1]).toBe("Quando o sol esquenta");
    expect(selected(html, f.lang)).toBe("es");
    expect(selected(html, f.tlang)).toBe("pt"); // pt-BR cai na opção "pt"
    expect(html).toMatch(
      new RegExp(`<textarea[^>]*id="${f.lyrics}"[^>]*lang="es"|lang="es"[^>]*id="${f.lyrics}"`),
    );
    expect(html).toContain("Para tirar a tradução, apague o texto dela");
  });

  it("um idioma guardado fora da lista continua escolhível e marcado", () => {
    const f = ids(track.id);
    const html = open({ lyrics: { lang: "sw", body: "Jambo" } });
    expect(selected(html, f.lang)).toBe("sw");
  });

  it("'Nenhuma' fica desabilitada enquanto a tradução tem texto (para não apagá-la com um toque)", () => {
    const f = ids(track.id);
    const withText = open({ translation: { lang: "en", body: "Hello" } });
    expect(optionTag(withText, f.tlang, "")).toContain('disabled=""');
    const none = open();
    expect(optionTag(none, f.tlang, "")).not.toContain("disabled");
    // Apagou o texto e o servidor ainda não respondeu: a escolha volta a ser possível.
    const key = fieldKey(trackScope(track.id), "translation");
    const cleared = open({ translation: { lang: "en", body: "Hello" } }, { drafts: { [key]: "" } });
    expect(optionTag(cleared, f.tlang, "")).not.toContain("disabled");
  });

  it("o que está sendo digitado vale mais que o do servidor", () => {
    const f = ids(track.id);
    const key = fieldKey(trackScope(track.id), "lyrics");
    const html = open({ lyrics: { lang: "es", body } }, { drafts: { [key]: "Otra letra" } });
    expect(textarea(html, f.lyrics)?.[1]).toBe("Otra letra");
  });

  it("a cifra tem o seu campo, sem idioma, em fonte mono e com a dica do ChordPro", () => {
    const f = ids(track.id);
    const empty = open();
    expect(textarea(empty, f.chords)?.[1]).toBe("");
    expect(empty).toContain("Cifra (ChordPro)");
    expect(empty).toContain('placeholder="[C]Se fue la [G]lluvia"');
    expect(empty).toContain("Escreva o acorde entre colchetes");
    expect(empty).toMatch(
      new RegExp(
        `<textarea[^>]*id="${f.chords}"[^>]*class="textarea textarea--mono"|class="textarea textarea--mono"[^>]*id="${f.chords}"`,
      ),
    );
    expect(empty).not.toMatch(new RegExp(`<textarea[^>]*id="${f.chords}"[^>]*lang=`));
    const filled = open({ chords: { body: "[Am]hola" } });
    expect(textarea(filled, f.chords)?.[1]).toBe("[Am]hola");
    const key = fieldKey(trackScope(track.id), "chords");
    const typing = open({ chords: { body: "[Am]hola" } }, { drafts: { [key]: "[C]otra" } });
    expect(textarea(typing, f.chords)?.[1]).toBe("[C]otra");
  });

  it("o erro do servidor aparece no campo da letra", () => {
    const f = ids(track.id);
    const key = fieldKey(trackScope(track.id), "lyrics");
    const html = open({}, { errors: { [key]: "Letra longa demais." } });
    expect(html).toContain("Letra longa demais.");
    expect(html).toMatch(new RegExp(`id="${f.lyrics}"[^>]*aria-invalid="true"`));
  });

  it("o contador só aparece perto do limite de 10 000 caracteres", () => {
    const f = ids(track.id);
    const key = fieldKey(trackScope(track.id), "lyrics");
    expect(open()).not.toContain(" / 10000");
    const near = open({}, { drafts: { [key]: "a".repeat(8000) } });
    expect(near).toContain("8000 / 10000");
    expect(near).toMatch(
      new RegExp(`id="${f.lyrics}"[^>]*maxLength="10000"|maxLength="10000"[^>]*id="${f.lyrics}"`),
    );
  });

  it("depois da liberação a letra e a tradução continuam editáveis; o resto, não", () => {
    const released = { editable: false, note: "Um bilhete com várias palavras." };
    const html = open({ ...released, translation: { lang: "en", body: "Hello" } });
    const f = ids(track.id);
    expect(html).toMatch(new RegExp(`id="t-${track.id}-title"[^>]*disabled=""`));
    for (const id of [f.lang, f.tlang, f.lyrics, f.translation]) {
      expect(html, id).not.toMatch(new RegExp(`id="${id}"[^>]*disabled=""`));
    }
    expect(html).toContain("A letra e a tradução ainda podem mudar.");
  });

  it("numa playlist removida tudo fica desabilitado", () => {
    const f = ids(track.id);
    const html = open({ translation: { lang: "en", body: "Hello" } }, { readOnly: true });
    for (const id of [f.lang, f.tlang, f.lyrics, f.translation]) {
      expect(html, id).toMatch(new RegExp(`id="${id}"[^>]*disabled=""`));
    }
  });

  it("o texto vai ao servidor como { lang, body } com o idioma que a tela mostra; em branco, null", () => {
    const encoders = (over: Partial<EditorTrack>) => {
      const binds: NonNullable<Parameters<typeof context>[1]>["binds"] = [];
      open(over, { binds });
      const of = (field: string) => binds.find((b) => b.field === field)?.encode;
      return { lyrics: of("lyrics")!, translation: of("translation")! };
    };

    const fresh = encoders({});
    expect(fresh.lyrics("la la")).toEqual({ lang: "pt", body: "la la" });
    expect(fresh.lyrics("  \n ")).toBeNull();
    expect(fresh.lyrics("")).toBeNull();

    const saved = encoders({
      lyrics: { lang: "es", body },
      translation: { lang: "pt-BR", body: "x" },
    });
    expect(saved.lyrics("nueva")).toEqual({ lang: "es", body: "nueva" });
    expect(saved.translation("nova")).toEqual({ lang: "pt-BR", body: "nova" });
  });
});

describe("aviso de link indisponível (T45)", () => {
  const broken = makeTrack(2, { linkStatus: "broken" });
  const view = makeView([makeTrack(1), broken, makeTrack(3)]);

  it("faixa que ainda pode mudar: selo de aviso no cabeçalho e a explicação", () => {
    const html = renderTrack(view, broken);
    expect(html).toContain('<span class="badge badge--warn"');
    expect(html).toContain("Link indisponível");
    expect(html).toContain("Troque o link antes de a faixa chegar.");
    expect(html).toMatch(/class="callout callout--warn"[^>]*role="note"/);
  });

  it("ok, não checado ou liberada: nada de aviso", () => {
    for (const track of [
      makeTrack(2, { linkStatus: "ok" }),
      makeTrack(2, { linkStatus: "unknown" }),
      makeTrack(2, { linkStatus: "broken", editable: false }),
    ]) {
      const html = renderTrack(makeView([makeTrack(1), track]), track);
      expect(html, track.linkStatus + track.editable).not.toContain("Link indisponível");
    }
  });

  it("playlist removida: sem aviso (ninguém mais troca o link)", () => {
    expect(renderTrack(view, broken, { readOnly: true })).not.toContain("Link indisponível");
  });
});

// --- Seções que abrem uma vez e erros que aparecem (T102) ---

const renderWith = <P extends object>(
  component: ComponentType<P>,
  view: EditorView,
  options?: Parameters<typeof context>[1],
  props: P = {} as P,
) =>
  renderToStaticMarkup(
    createElement(
      EditorContext.Provider,
      { value: context(view, options) },
      createElement(component, props),
    ),
  );

/** O `aria-expanded` do botão da seção `id` (ex.: `about`, `theme`). */
const expanded = (html: string, id: string) =>
  /aria-expanded="(true|false)"/.exec(
    new RegExp(`<button[^>]*aria-controls="${id}-body"[^>]*>`).exec(html)?.[0] ?? "",
  )?.[1];

describe("PlaylistForm: só o erro de um campo de 'Sobre' abre a seção", () => {
  const published = makeView([makeTrack(1)], { status: "published", title: "Dez" });
  const about = (errors: Record<string, string>) =>
    renderWith(PlaylistForm, published, { errors }, { autoFocusTitle: false });

  it("sem erro, a publicada fica fechada", () => {
    expect(expanded(about({}), "about")).toBe("false");
  });

  it("erro no título abre", () => {
    const html = about({ [fieldKey("playlist", "title")]: "O título é obrigatório." });
    expect(expanded(html, "about")).toBe("true");
  });

  it("erro no epílogo ou no tema (campos de outras seções) não abre 'Sobre'", () => {
    expect(expanded(about({ [fieldKey("playlist", "epilogue")]: "Não deu." }), "about")).toBe(
      "false",
    );
    expect(expanded(about({ [fieldKey("playlist", "theme")]: "Não deu." }), "about")).toBe("false");
  });
});

describe("ThemePicker: o erro aparece e abre a seção", () => {
  const view = makeView([makeTrack(1)], { status: "published", title: "Dez" });

  it("sem erro: fechada e sem alerta", () => {
    const html = renderWith(ThemePicker, view);
    expect(expanded(html, "theme")).toBe("false");
    expect(html).not.toContain('role="alert"');
  });

  it("com erro em playlist/theme: aberta, com a mensagem num alerta embaixo da grade", () => {
    const html = renderWith(ThemePicker, view, {
      errors: { [fieldKey("playlist", "theme")]: "Não deu para salvar o tema." },
    });
    expect(expanded(html, "theme")).toBe("true");
    expect(html).toMatch(
      /<p class="field-result" data-state="error" role="alert">Não deu para salvar o tema\.<\/p>/,
    );
    expect(html.indexOf("theme-grid")).toBeLessThan(html.indexOf("Não deu para salvar o tema."));
  });
});

describe("faixa recolhida com erro de salvar", () => {
  const one = makeTrack(1, { note: "Um bilhete com várias palavras aqui." });
  const two = makeTrack(2);
  const view = makeView([one, two], { status: "published", title: "Dez" });
  const err = { [fieldKey(trackScope(one.id), "note")]: "Não deu para salvar o bilhete." };

  it("o selo vira 'Não salvou' (com prioridade) e o texto escondido do botão também diz", () => {
    const html = renderWith(TrackRow, view, { errors: err }, { track: one });
    expect(html).toContain('<span class="badge badge--warn">Não salvou</span>');
    expect(html).not.toContain('bilhete pronto</span><span class="badge">');
    expect(html).toMatch(/visually-hidden">Editar o dia 1\. Não salvou</);
  });

  it("sem erro, o selo de sempre; o erro de outra faixa não vaza", () => {
    expect(renderWith(TrackRow, view, {}, { track: one })).not.toContain("Não salvou");
    expect(renderWith(TrackRow, view, { errors: err }, { track: two })).not.toContain("Não salvou");
  });

  it("o erro de mover não conta como 'não salvou' (tem a linha própria)", () => {
    const move = { [fieldKey(trackScope(one.id), "move")]: "Não deu para mover." };
    expect(renderWith(TrackRow, view, { errors: move }, { track: one })).not.toContain(
      "Não salvou",
    );
  });

  it("a lista acrescenta a linha de alerta com o número da faixa; a aberta não repete", () => {
    const html = renderWith(TrackList, view, { errors: err });
    expect(html).toContain(
      '<p class="field-result" data-state="error" role="alert">Dia 1: Não deu para salvar o bilhete.</p>',
    );
    expect(html).toContain("Não salvou");
  });
});
