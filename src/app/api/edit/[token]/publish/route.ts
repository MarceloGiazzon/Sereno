import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { wakeAfterChange } from "@/server/jobs/wake";
import { json, rejectCrossSite } from "@/server/http/respond";
import { publish } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * Idempotente: publicar uma playlist já publicada devolve a mesma view. Uma pausada volta ao ar no mesmo endereço (M9,
 * D7); quem pediu aviso pode ter faixas devidas, então a fila é acordada.
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const view = await publish(key, getNow(request.headers));
  await wakeAfterChange();
  return json(view);
});
