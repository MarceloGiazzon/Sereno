import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { json, noContent, readJson, rejectCrossSite } from "@/server/http/respond";
import { playlistPatch } from "@/server/http/schemas";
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
  return json(await updatePlaylist(token, patch, getNow(request.headers)));
});

export const DELETE = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  await deletePlaylist(token);
  return noContent();
});
