"use client";

import type { EditorTrack } from "@/server/views/editor";
import { Icon } from "../icons/Icon";
import { useEditor } from "./EditorContext";
import { canMove } from "./editor-state";

/**
 * A alça de arrastar (o "grip" do protótipo). Quem a recebe é o `TrackList`, que escuta os ponteiros.
 * Fica escondida de leitores de tela e fora da ordem do Tab: os botões ↑ e ↓ da faixa aberta são a
 * alternativa acessível.
 */
export function DragHandle({ track }: { track: EditorTrack }) {
  const { state, readOnly } = useEditor();
  const { tracks } = state.view;
  if (readOnly || !(canMove(tracks, track.id, -1) || canMove(tracks, track.id, 1))) return null;
  return (
    <span className="track-editor__handle" data-drag-handle="" aria-hidden="true">
      <Icon name="grip" />
    </span>
  );
}
