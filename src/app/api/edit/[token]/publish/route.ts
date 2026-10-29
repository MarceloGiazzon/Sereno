import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { json, rejectCrossSite } from "@/server/http/respond";
import { publish } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/** Idempotente: publicar uma playlist já publicada devolve a mesma view. */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  return json(await publish(token, getNow(request.headers)));
});
