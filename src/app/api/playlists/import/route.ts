import { getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { MAX_IMPORT_BYTES, json, readJson, rejectCrossSite } from "@/server/http/respond";
import { importPlaylistBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { importPlaylist } from "@/server/services/import";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Cria um rascunho a partir do arquivo de "Baixar uma cópia" (T73). Conta no mesmo limite de
 * `POST /api/playlists` e pede o mesmo convite; um arquivo que não vale volta com os lugares do
 * problema em `details.fields`, na língua de quem pediu.
 */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  enforceLimit(limiters().createPlaylist, request.headers);
  const body = await readJson(request, importPlaylistBody, MAX_IMPORT_BYTES);
  const created = await importPlaylist(body, getLocale(request.headers), getNow(request.headers));
  return json(created, { status: 201 });
});
