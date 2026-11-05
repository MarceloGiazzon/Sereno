import { requireUser } from "@/server/auth/require";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { handle } from "@/server/http/errors";
import { json } from "@/server/http/respond";
import { listOwned, listReceived } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * “Minhas playlists” da conta (`owned`) e as “Recebidas” (`received`: as playlists no ar cujo convite esta conta abriu,
 * sem nada das faixas). Sem sessão, 401.
 */
export const GET = handle(async (request: Request) => {
  const { user } = await requireUser(request.headers, getNow(request.headers));
  const [owned, received] = await Promise.all([listOwned(db, user.id), listReceived(db, user.id)]);
  return json({ owned, received });
});
