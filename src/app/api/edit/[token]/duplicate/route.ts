import { getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, readJson, rejectCrossSite } from "@/server/http/respond";
import { duplicatePlaylistBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { duplicatePlaylist } from "@/server/services/import";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * Um rascunho novo com o conteúdo desta playlist (T73), "(cópia)" no título na língua de quem pediu.
 * Conta no mesmo limite de `POST /api/playlists`; o link de edição faz as vezes do convite (R-18), menos
 * depois das playlists grátis, quando o corpo opcional traz o código (T144).
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  enforceLimit(limiters().createPlaylist, request.headers);
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const body = await readJson(request, duplicatePlaylistBody);
  const created = await duplicatePlaylist(
    key,
    getLocale(request.headers),
    getNow(request.headers),
    body.inviteCode,
  );
  return json(created, { status: 201 });
});
