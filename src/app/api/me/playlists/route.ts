import { requireUser } from "@/server/auth/require";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { handle } from "@/server/http/errors";
import { json } from "@/server/http/respond";
import { listOwned } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * “Minhas playlists” da conta. `received` (os convites recebidos) chega na T130; já faz parte da forma da resposta
 * para a tela não mudar de contrato depois. Sem sessão, 401.
 */
export const GET = handle(async (request: Request) => {
  const { user } = await requireUser(request.headers, getNow(request.headers));
  return json({ owned: await listOwned(db, user.id), received: [] });
});
