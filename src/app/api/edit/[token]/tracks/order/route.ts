import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, readJson, rejectCrossSite } from "@/server/http/respond";
import { reorderBody } from "@/server/http/schemas";
import { reorderTracks } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/** `trackIds` são só as faixas editáveis, na nova ordem (as liberadas ficam onde estão). */
export const PUT = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const { trackIds } = await readJson(request, reorderBody);
  return json(await reorderTracks(key, trackIds, getNow(request.headers)));
});
