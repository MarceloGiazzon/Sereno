import { authMethods } from "@/server/auth/config";
import { sessionCookie } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, readAccountJson, readAllClaimTokens, rejectCrossSite } from "@/server/http/respond";
import { verifyBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { verifyEmailToken } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Confirma o e-mail. O link do e-mail só abre uma página com um botão; **só este POST gasta o token**, para
 * o robô de prévia ou o antivírus que abre o link não gastar a verificação (D10). Abre a sessão.
 */
export const POST = handle(async (request: Request) => {
  if (!authMethods().password) throw notFound();
  rejectCrossSite(request);
  enforceLimit(limiters().verify, request.headers);
  const body = await readAccountJson(request, verifyBody);
  const signedIn = await verifyEmailToken(
    body.token,
    body.next,
    readAllClaimTokens(request.headers),
    getNow(request.headers),
  );
  return json(
    { next: signedIn.next },
    { headers: { "Set-Cookie": sessionCookie(signedIn.sessionToken) } },
  );
});
