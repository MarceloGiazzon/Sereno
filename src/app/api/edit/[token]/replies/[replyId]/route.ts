import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { json, rejectCrossSite } from "@/server/http/respond";
import { deleteReply } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string; replyId: string }> };

/** Apaga uma resposta ao bilhete desta playlist (T78). Saída: `EditorView`. */
export const DELETE = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token, replyId } = await params;
  return json(await deleteReply(token, replyId, getNow(request.headers)));
});
