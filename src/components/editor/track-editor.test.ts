import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getDictionary } from "@/i18n";
import type { EditorTrack, EditorView } from "@/server/views/editor";
import { AddTrack } from "./AddTrack";
import { editorApi } from "./api";
import { EditorContext, type EditorContextValue } from "./EditorContext";
import { initialState, reducer, trackScope, valueOf, type EditorAction } from "./editor-state";
import { TOKEN, makeTrack, makeView } from "./fixtures";
import { makeT, pickEditorMessages } from "./messages";
import { createSaveQueue, fieldKey } from "./save-queue";
import { TrackEditor } from "./TrackEditor";

// `TrackEditor` e `AddTrack` dentro de um contexto montado à mão: dá para ver faixas que o editor não abre
// sozinho (a liberada) e os erros que o servidor devolve.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

const t = makeT(pickEditorMessages(getDictionary("pt-BR")));

function context(
  view: EditorView,
  options: {
    errors?: Record<string, string>;
    drafts?: Record<string, string>;
    readOnly?: boolean;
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
    format: null,
    readOnly: options.readOnly ?? false,
    bind: (scope, field) => {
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
    expect(html).not.toContain("(opcional)");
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

  it("bilhete de 1 ou 2 palavras avisa que só aparece na hora (D-003); com 3 ou mais, não", () => {
    const warn = "Com menos de 3 palavras o bilhete não se embaralha";
    for (const note of ["Saudade.", "Boa viagem"]) {
      const short = makeTrack(2, { note });
      expect(renderTrack(makeView([short]), short), note).toContain(warn);
    }
    for (const note of ["", "Boa viagem, amiga."]) {
      const fine = makeTrack(2, { note });
      expect(renderTrack(makeView([fine]), fine), note).not.toContain(warn);
    }
  });

  it("o aviso olha o que está sendo digitado, não só o que o servidor guardou", () => {
    const saved = makeTrack(2, { note: "Um bilhete com várias palavras." });
    const key = fieldKey(trackScope(saved.id), "note");
    expect(renderTrack(makeView([saved]), saved, { drafts: { [key]: "Oi" } })).toContain(
      "Com menos de 3 palavras",
    );
  });

  it("o contador acompanha o rascunho e usa o limite da view", () => {
    const saved = makeTrack(2, { note: "abc" });
    const key = fieldKey(trackScope(saved.id), "note");
    const html = renderTrack(
      { ...makeView([saved]), limits: { maxTracks: 60, maxNote: 600 } },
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
