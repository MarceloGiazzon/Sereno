"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type Dispatch } from "react";
import type { EditorView } from "@/server/views/editor";
import { editorApi } from "./api";
import { PLAYLIST, type EditorAction } from "./editor-state";
import { errorMessage, shouldRefresh } from "./errors";
import type { T } from "./messages";
import { createSaveQueue, fieldKey, type SaveQueue } from "./save-queue";

const TRACK_PREFIX = "track:";

/**
 * Liga a fila de salvamento ao estado da tela: o que o servidor devolve (quando a fila esvazia) vira a
 * `view` nova, e o que ele recusa vira mensagem no campo. Manda o que está esperando quando a aba vai
 * para o fundo ou a rede volta, e avisa antes de fechar a página com alteração não salva.
 */
export function useSaveQueue(token: string, dispatch: Dispatch<EditorAction>, t: T) {
  const api = useMemo(() => editorApi(token), [token]);

  const [queue] = useState<SaveQueue<EditorView>>(() => {
    const created: SaveQueue<EditorView> = createSaveQueue<EditorView>({
      send: (scope, patch) =>
        scope === PLAYLIST
          ? api.patchPlaylist(patch)
          : api.patchTrack(scope.slice(TRACK_PREFIX.length), patch),
      onEvent: (event) => {
        if (event.type === "idle") {
          dispatch({ type: "view", view: event.view, pending: created.getSnapshot().pending });
          return;
        }
        dispatch({
          type: "rejected",
          keys: event.fields.map((field) => fieldKey(event.scope, field)),
          message: errorMessage(event.error, t),
        });
        // A faixa pode ter travado ou a playlist ter sido removida desde que a tela abriu: busca de novo.
        if (shouldRefresh(event.error)) void created.exec(() => api.get());
      },
    });
    return created;
  });

  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);

  useEffect(() => {
    const flush = () => queue.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") queue.flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (queue.getSnapshot().pending.size === 0) return;
      queue.flush();
      event.preventDefault(); // o navegador pergunta se a pessoa quer mesmo sair
    };
    window.addEventListener("online", flush);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibility);
      queue.flush();
    };
  }, [queue]);

  return { queue, snapshot, api };
}
