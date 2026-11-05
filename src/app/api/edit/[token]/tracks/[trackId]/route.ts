import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, readJson, rejectCrossSite } from "@/server/http/respond";
import { trackPatch } from "@/server/http/schemas";
import { wakeAfterChange } from "@/server/jobs/wake";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { deleteTrack, updateTrack } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string; trackId: string }> };

const isLink = (value: string | null | undefined) => !!value && value.trim() !== "";

export const PATCH = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token, trackId } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const patch = await readJson(request, trackPatch);
  // Trocar o link também consulta o oEmbed: conta no mesmo limite de quem adiciona faixas.
  if (isLink(patch.youtubeUrl) || isLink(patch.spotifyUrl)) {
    enforceLimit(limiters().linkLookup, request.headers);
  }
  return json(await updateTrack(key, trackId, patch, getNow(request.headers)));
});

export const DELETE = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token, trackId } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const view = await deleteTrack(key, trackId, getNow(request.headers));
  await wakeAfterChange();
  return json(view);
});
