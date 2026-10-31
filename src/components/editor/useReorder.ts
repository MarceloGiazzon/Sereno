import { useEditor } from "./EditorContext";
import { editableIds, moveTrackTo, trackScope } from "./editor-state";
import { errorMessage } from "./errors";
import { fieldKey } from "./save-queue";

/**
 * Leva a faixa `id` para o índice `to` (botões ↑ ↓ e arrastar usam o mesmo caminho): a tela muda na
 * hora, o servidor confirma, e se recusar a ordem do servidor volta e o erro aparece na faixa.
 */
export function useReorder(): (id: string, to: number) => Promise<void> {
  const { t, state, dispatch, queue, api } = useEditor();
  return async (id, to) => {
    const order = moveTrackTo(state.view.tracks, id, to);
    if (!order) return;
    const key = fieldKey(trackScope(id), "move");
    dispatch({ type: "clearError", key });
    dispatch({ type: "moveTo", id, to });
    const result = await queue.exec(() => api.reorder(editableIds(order)));
    if (result.ok) return;
    dispatch({ type: "rejected", keys: [key], message: errorMessage(result, t) });
    void queue.exec(() => api.get());
  };
}
