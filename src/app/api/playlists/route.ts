import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { json, readJson, rejectCrossSite } from "@/server/http/respond";
import { createPlaylistBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { createPlaylist } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Cria um rascunho e devolve o token de edição, que só existe nesta resposta (no banco fica o
 * hash). O limite vem antes da conferência do convite: ele também freia quem tenta adivinhá-lo.
 */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  enforceLimit(limiters().createPlaylist, request.headers);
  const body = await readJson(request, createPlaylistBody);
  return json(await createPlaylist(body, getNow(request.headers)), { status: 201 });
});
