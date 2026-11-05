import { authMethods } from "@/server/auth/config";
import { sessionCookie } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, readAccountJson, readAllClaimTokens, rejectCrossSite } from "@/server/http/respond";
import { resetBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { resetPasswordWithToken } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Grava a senha nova com o token do e-mail. Derruba as outras sessões da conta e abre uma nova neste
 * aparelho. Como na verificação, o link só abre uma página: o token só é gasto por este POST.
 */
export const POST = handle(async (request: Request) => {
  if (!authMethods().password) throw notFound();
  rejectCrossSite(request);
  enforceLimit(limiters().reset, request.headers);
  const body = await readAccountJson(request, resetBody);
  const signedIn = await resetPasswordWithToken(
    body,
    readAllClaimTokens(request.headers),
    getNow(request.headers),
  );
  return json(
    { next: signedIn.next },
    { headers: { "Set-Cookie": sessionCookie(signedIn.sessionToken) } },
  );
});
