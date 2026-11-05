import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, readJson, rejectCrossSite } from "@/server/http/respond";
import { addTrackBody } from "@/server/http/schemas";
import { wakeAfterChange } from "@/server/jobs/wake";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { addTrack } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/** Adiciona uma faixa no fim. Consulta o oEmbed, então divide o limite de links com a pré-visualização. */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  enforceLimit(limiters().linkLookup, request.headers);
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const body = await readJson(request, addTrackBody);
  const view = await addTrack(key, body, getNow(request.headers));
  await wakeAfterChange(); // faixa nova numa playlist publicada é mais um instante a avisar
  return json(view, { status: 201 });
});
