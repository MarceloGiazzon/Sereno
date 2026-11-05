import { requireUser } from "@/server/auth/require";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { handle } from "@/server/http/errors";
import { json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { attachPlaylistsBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { attachPlaylists } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * “Trazer do aparelho”: dá à conta da sessão as playlists cujos links de edição o aparelho guardava. Só ganha dono quem
 * ainda não tem. `{ attached }` diz quantas passaram a ser da conta, sem apontar as que ficaram de fora.
 */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  const { user } = await requireUser(request.headers, getNow(request.headers));
  enforceLimit(limiters().attachPlaylists, request.headers);
  const { editTokens } = await readAccountJson(request, attachPlaylistsBody);
  return json({ attached: await attachPlaylists(db, user.id, editTokens) });
});
