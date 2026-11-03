import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { wakeAfterChange } from "@/server/jobs/wake";
import { json, noContent, readJson, rejectCrossSite } from "@/server/http/respond";
import { playlistPatch, touchesReleases } from "@/server/http/schemas";
import { deletePlaylist, getEditor, updatePlaylist } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

export const GET = handle(async (request: Request, { params }: Context) => {
  const { token } = await params;
  return json(await getEditor(token, getNow(request.headers)));
});

export const PATCH = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const patch = await readJson(request, playlistPatch);
  const view = await updatePlaylist(token, patch, getNow(request.headers));
  // Só o calendário e o epílogo (a liberação N+1) mudam o instante do próximo aviso; o salvamento
  // automático do título não acorda a fila.
  if (touchesReleases(patch)) await wakeAfterChange();
  return json(view);
});

export const DELETE = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  await deletePlaylist(token);
  return noContent();
});
