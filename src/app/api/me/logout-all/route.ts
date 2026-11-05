import { requireUser } from "@/server/auth/require";
import { clearSessionCookie } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { NO_STORE, rejectCrossSite } from "@/server/http/respond";
import { logoutAll } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Sair de todos os aparelhos, inclusive este: apaga as sessões da conta e o cookie. 204. */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  const { user } = await requireUser(request.headers, getNow(request.headers));
  await logoutAll(user.id);
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": NO_STORE, "Set-Cookie": clearSessionCookie() },
  });
});
