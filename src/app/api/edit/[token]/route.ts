import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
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
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  return json(await getEditor(key, getNow(request.headers)));
});

export const PATCH = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const patch = await readJson(request, playlistPatch);
  const view = await updatePlaylist(key, patch, getNow(request.headers));
  // Só o calendário e o epílogo (a liberação N+1) mudam o instante do próximo aviso; o salvamento
  // automático do título não acorda a fila.
  if (touchesReleases(patch)) await wakeAfterChange();
  return json(view);
});

export const DELETE = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  await deletePlaylist(key);
  return noContent();
});
