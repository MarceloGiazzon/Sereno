import { getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, rejectCrossSite } from "@/server/http/respond";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { duplicatePlaylist } from "@/server/services/import";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * Um rascunho novo com o conteúdo desta playlist (T73), "(cópia)" no título na língua de quem pediu.
 * Conta no mesmo limite de `POST /api/playlists`; o link de edição faz as vezes do convite (R-18).
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  enforceLimit(limiters().createPlaylist, request.headers);
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const created = await duplicatePlaylist(key, getLocale(request.headers), getNow(request.headers));
  return json(created, { status: 201 });
});
