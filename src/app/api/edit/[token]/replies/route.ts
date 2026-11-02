import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { json, rejectCrossSite } from "@/server/http/respond";
import { deleteAllReplies } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/** Apaga todas as respostas ao bilhete desta playlist (T78). Saída: `EditorView`. */
export const DELETE = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  return json(await deleteAllReplies(token, getNow(request.headers)));
});
