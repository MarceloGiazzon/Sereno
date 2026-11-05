import { clearSessionCookie, endSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { handle } from "@/server/http/errors";
import { NO_STORE, readSessionToken, rejectCrossSite } from "@/server/http/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Sair deste aparelho: apaga a sessão no banco e o cookie no navegador. Sempre 204, tenha ou não sessão
 * (sair duas vezes não é erro). Funciona mesmo que a instância tenha desligado todas as formas de entrar
 * depois de a pessoa entrar: limpar o próprio cookie nunca deve falhar.
 */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  await endSession(db, readSessionToken(request.headers));
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": NO_STORE, "Set-Cookie": clearSessionCookie() },
  });
});
