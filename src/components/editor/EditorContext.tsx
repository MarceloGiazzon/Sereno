"use client";

import { createContext, useContext, type Dispatch } from "react";
import type { EditorView } from "@/server/views/editor";
import type { ListenerFormat } from "../listener/format";
import type { EditorApi } from "./api";
import type { EditorAction, EditorState } from "./editor-state";
import type { T } from "./messages";
import type { QueueSnapshot, SaveQueue } from "./save-queue";

/** Um campo de texto ligado ao servidor: o valor que se vê, o erro e o que fazer ao digitar e ao sair. */
export type Bound = {
  value: string;
  error: string | undefined;
  onChange: (value: string, immediate?: boolean) => void;
  onFocus: () => void;
  onBlur: () => void;
};

export type EditorContextValue = {
  t: T;
  token: string;
  /** O endereço completo da página de edição (com o `PUBLIC_URL`), para o painel de compartilhar. */
  editUrl: string;
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  snapshot: QueueSnapshot;
  queue: SaveQueue<EditorView>;
  api: EditorApi;
  /** Datas e horas no fuso da playlist. `null` até a hidratação: o formato do `Intl` pode diferir entre o Node e o navegador. */
  format: ListenerFormat | null;
  /** A playlist foi removida pela moderação: nada mais muda (D-005). */
  readOnly: boolean;
  /** O idioma da interface (nomes de idiomas, idioma padrão da letra). */
  locale: string;
  /**
   * `encode` troca o texto digitado pelo valor que a fila manda no campo (a letra vai como
   * `{ lang, body }`, não como texto); o rascunho e o erro seguem sendo o texto.
   */
  bind: (scope: string, field: string, encode?: (value: string) => unknown) => Bound;
};

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error("useEditor fora do <Editor>");
  return value;
}
