// O estado da tela do editor, sem React: a `EditorView` que o servidor mandou, mais o que a pessoa
// digitou e ainda não foi confirmado (`drafts`). O que se vê num campo é o rascunho, se houver, e senão o
// valor do servidor. As regras abaixo (quando um rascunho some, o que é mandado, como se move uma faixa)
// são o que faz a tela não apagar o que está sendo digitado nem desfazer uma edição com uma resposta velha.

import { planNote, type NoteMode } from "@/core/reveal";
import type { EditorTrack, EditorView } from "@/server/views/editor";
import { EDIT_TOKEN_SHAPE, editPath, type MineEntry } from "./myPlaylistsStore";
import { fieldKey } from "./save-queue";

export const PLAYLIST = "playlist";
export const trackScope = (id: string) => `track:${id}`;

export type EditorState = {
  view: EditorView;
  /** Texto digitado e ainda não confirmado: `escopo/campo` → valor. */
  drafts: Record<string, string>;
  /** O campo com foco, que nunca é trocado por um valor do servidor enquanto se digita. */
  focused: string | null;
  /** Mensagem de um campo que o servidor recusou. */
  errors: Record<string, string>;
  /** Só uma faixa fica aberta por vez. */
  openTrackId: string | null;
};

export type EditorAction =
  | { type: "edit"; key: string; value: string }
  | { type: "focus"; key: string }
  | { type: "blur"; key: string }
  | { type: "view"; view: EditorView; pending: ReadonlySet<string> }
  | { type: "rejected"; keys: string[]; message: string }
  | { type: "clearError"; key: string }
  | { type: "open"; id: string | null }
  | { type: "moveTo"; id: string; to: number };

export const firstEditable = (view: EditorView): string | null =>
  view.tracks.find((track) => track.editable)?.id ?? null;

export function initialState(view: EditorView): EditorState {
  // Na playlist publicada as faixas começam recolhidas (a tela é longa); o rascunho abre a primeira.
  const openTrackId = view.playlist.status === "draft" ? firstEditable(view) : null;
  return { view, drafts: {}, focused: null, errors: {}, openTrackId };
}

/** O valor do campo `key` segundo o servidor ("" quando não há). */
export function serverValue(view: EditorView, key: string): string {
  const slash = key.indexOf("/");
  const scope = key.slice(0, slash);
  const field = key.slice(slash + 1);
  if (scope === PLAYLIST) {
    const value = (view.playlist as Record<string, unknown>)[field];
    return typeof value === "string" ? value : "";
  }
  const track = view.tracks.find((t) => trackScope(t.id) === scope);
  if (!track) return "";
  switch (field) {
    case "title":
      return track.title;
    case "artist":
      return track.artist;
    case "note":
      return track.note;
    case "lyrics":
      return track.lyrics?.body ?? "";
    case "translation":
      return track.translation?.body ?? "";
    case "chords":
      return track.chords?.body ?? "";
    case "youtubeUrl":
      return track.youtube?.url ?? "";
    case "spotifyUrl":
      return track.spotify?.url ?? "";
    default:
      return "";
  }
}

/** O que a tela mostra no campo. */
export function valueOf(state: EditorState, key: string): string {
  return state.drafts[key] ?? serverValue(state.view, key);
}

const DATE = /^(\d{4})-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Data e horário incompletos (o campo vazio no meio da digitação, num celular) ficam só na tela: mandar
 * isso daria erro de validação por nada. O servidor decide o resto (dia que não existe, ano fora de 2000-2999).
 */
export function isSendable(key: string, value: string): boolean {
  if (key === fieldKey(PLAYLIST, "startDate")) {
    const year = Number(DATE.exec(value)?.[1]);
    return year >= 2000 && year <= 2999;
  }
  if (key === fieldKey(PLAYLIST, "releaseTime")) return TIME.test(value);
  return true;
}

export function reducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "edit": {
      const { [action.key]: _hidden, ...errors } = state.errors;
      void _hidden;
      return { ...state, drafts: { ...state.drafts, [action.key]: action.value }, errors };
    }
    case "focus":
      return { ...state, focused: action.key };
    case "blur": {
      const focused = state.focused === action.key ? null : state.focused;
      const draft = state.drafts[action.key];
      // Um rascunho igual ao do servidor, ou que nunca poderia ser mandado (data incompleta), não tem o que esperar.
      const dead =
        draft !== undefined &&
        (draft === serverValue(state.view, action.key) || !isSendable(action.key, draft));
      if (!dead) return focused === state.focused ? state : { ...state, focused };
      const { [action.key]: _gone, ...drafts } = state.drafts;
      void _gone;
      return { ...state, focused, drafts };
    }
    case "view": {
      // Um rascunho sobrevive se ainda há algo a mandar para o campo (`pending`) ou se a pessoa está nele.
      const drafts: Record<string, string> = {};
      for (const [key, value] of Object.entries(state.drafts)) {
        if (action.pending.has(key) || key === state.focused) drafts[key] = value;
      }
      const open = action.view.tracks.some((t) => t.id === state.openTrackId)
        ? state.openTrackId
        : null;
      return {
        ...state,
        view: action.view,
        drafts,
        errors: withoutLockedErrors(state.errors, action.view),
        openTrackId: open,
      };
    }
    case "rejected": {
      const drafts = { ...state.drafts };
      const errors = { ...state.errors };
      for (const key of action.keys) {
        delete drafts[key];
        errors[key] = action.message;
      }
      // Se a `view` já mostra o campo travado (a resposta da busca chegou antes), o erro não fica.
      return { ...state, drafts, errors: withoutLockedErrors(errors, state.view) };
    }
    case "clearError": {
      if (!(action.key in state.errors)) return state;
      const { [action.key]: _gone, ...errors } = state.errors;
      void _gone;
      return { ...state, errors };
    }
    case "open":
      return { ...state, openTrackId: action.id };
    case "moveTo": {
      const tracks = moveTrackTo(state.view.tracks, action.id, action.to);
      return tracks ? { ...state, view: { ...state.view, tracks } } : state;
    }
  }
}

/**
 * Leva a faixa `id` para o índice `to`, empurrando as que estão no caminho. As travadas (liberadas ou
 * com o bilhete em revelação) ficam onde estão, e a outra nunca passa por cima delas: se há uma no caminho, a faixa para antes dela.
 * Cada posição guarda a data e a fase dela (quem se muda é a música, não o dia). `null` se a faixa
 * não sai do lugar.
 */
export function moveTrackTo(tracks: EditorTrack[], id: string, to: number): EditorTrack[] | null {
  const from = tracks.findIndex((t) => t.id === id);
  const moving = tracks[from];
  if (!moving || !moving.movable) return null;
  const step = to < from ? -1 : 1;
  let end = from;
  while (end !== to && end + step >= 0 && end + step < tracks.length) {
    if (!tracks[end + step]!.movable) break;
    end += step;
  }
  if (end === from) return null;
  const order = tracks.slice();
  order.splice(from, 1);
  order.splice(end, 0, moving);
  return order.map((track, i) => {
    const slot = tracks[i]!;
    return { ...track, position: slot.position, releaseAt: slot.releaseAt, phase: slot.phase };
  });
}

/** Troca a faixa `id` com a vizinha da direção dada; `null` se não dá (ver `moveTrackTo`). */
export function moveTrack(
  tracks: EditorTrack[],
  id: string,
  direction: -1 | 1,
): EditorTrack[] | null {
  const from = tracks.findIndex((t) => t.id === id);
  return from < 0 ? null : moveTrackTo(tracks, id, from + direction);
}

/**
 * Onde a faixa arrastada cai: quantas das outras faixas (`middles` é o meio de cada uma, de cima para
 * baixo, sem a arrastada) ficam acima do ponteiro. É o índice dela na lista depois de solta.
 */
export const dropIndex = (middles: readonly number[], pointerY: number): number =>
  middles.filter((middle) => middle < pointerY).length;

/** O corpo de `PUT /tracks/order`: só as faixas que ainda se movem, na ordem em que estão. */
export const movableIds = (tracks: EditorTrack[]): string[] =>
  tracks.filter((t) => t.movable).map((t) => t.id);

/**
 * Os erros de salvar guardados para uma faixa (qualquer campo dela, menos o aviso de mover, que tem a
 * sua própria linha): a faixa recolhida não os mostra, então a lista e o selo é que avisam (T102).
 */
export function trackErrors(state: Pick<EditorState, "errors">, trackId: string): string[] {
  const prefix = `${trackScope(trackId)}/`;
  return Object.entries(state.errors)
    .filter(([key]) => key.startsWith(prefix) && key !== `${prefix}move`)
    .map(([, message]) => message);
}

/**
 * Tira os erros de um campo que a `view` nova mostra travado (T110). Depois de um 409 a tela busca a
 * faixa de novo, o campo vira `disabled` e a pessoa não tem mais como corrigi-lo: o erro nunca sairia
 * e o selo "Não salvou" ficaria no lugar de "Liberada" até recarregar. O cartão da faixa já diz que
 * ela está travada. Letra, tradução e cifras seguem editáveis e guardam o erro.
 */
function withoutLockedErrors(
  errors: Record<string, string>,
  view: EditorView,
): Record<string, string> {
  const locked = new Set<string>();
  for (const track of view.tracks) {
    const key = (field: string) => fieldKey(trackScope(track.id), field);
    if (!track.editable) {
      for (const field of ["title", "artist", "youtubeUrl", "spotifyUrl", "note"]) {
        locked.add(key(field));
      }
    }
    if (!track.noteEditable) locked.add(key("note"));
    if (!track.movable) {
      locked.add(key("move"));
      locked.add(key("remove"));
    }
  }
  const kept = Object.entries(errors).filter(([key]) => !locked.has(key));
  return kept.length === Object.keys(errors).length ? errors : Object.fromEntries(kept);
}

export function canMove(tracks: EditorTrack[], id: string, direction: -1 | 1): boolean {
  return moveTrack(tracks, id, direction) !== null;
}

/** O que falta para publicar, ou `null` se já dá. (O servidor confere de novo.) */
/** Rascunho recém-criado: sem título e sem faixas. É quando o cabeçalho convida a criar. */
export const isNewDraft = (view: EditorView): boolean =>
  view.playlist.status === "draft" && view.playlist.title === "" && view.tracks.length === 0;

export function publishBlocker(view: EditorView): "title" | "tracks" | null {
  if (view.playlist.title.trim() === "") return "title";
  if (view.tracks.length === 0) return "tracks";
  return null;
}

/**
 * Como o servidor vai embaralhar o bilhete (a mesma conta de `prepareNote`): por palavras, por letras
 * (menos de 4 palavras) ou nada. Bilhete em branco não tem modo: `null`.
 */
export const noteMode = (note: string): NoteMode | null =>
  note.trim() === "" ? null : planNote(note).mode;

/** Bilhete curto demais, ou só de peças iguais, para embaralhar (D-003, D-019): só aparece na hora da música. */
export const noteTooShortToScramble = (note: string): boolean => noteMode(note) === "none";

/**
 * A entrada de `sereno-mine` para esta playlist; `null` se foi removida (o que já estava lá fica) **ou se a chave não é
 * um token de edição**: o dono que abre `/e/<id>` com a sessão não tem link para guardar, e o id da playlist não é um.
 */
export function mineEntryOf(view: EditorView, token: string, now: Date): MineEntry | null {
  const { playlist } = view;
  if (!EDIT_TOKEN_SHAPE.test(token)) return null;
  if (playlist.status === "removed") return null;
  return {
    title: playlist.title,
    slug: playlist.slug,
    editUrl: editPath(token),
    // Pausada já foi publicada: a página existe (e diz que está pausada), então não é “Rascunho”.
    published: playlist.status === "published" || playlist.status === "paused",
    updatedAt: now.toISOString(),
  };
}
