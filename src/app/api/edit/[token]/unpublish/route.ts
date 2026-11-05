import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, rejectCrossSite } from "@/server/http/respond";
import { unpublish } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * Despublicar é pausar (D7): a playlist passa a `paused`, no mesmo endereço, e quem abre o link vê que ela está pausada.
 * Só de uma publicada: um rascunho ou uma pausada dá 409, uma removida pela moderação, 410. Saída: `EditorView`.
 * Não acorda a fila: o despertar já agendado acha a playlist fora do ar e não manda nada.
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const now = getNow(request.headers);
  const key = await editorKeyFrom(token, request.headers, now);
  return json(await unpublish(key, now));
});
