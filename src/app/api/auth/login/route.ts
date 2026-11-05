import { authMethods } from "@/server/auth/config";
import { sessionCookie } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, readAccountJson, readAllClaimTokens, rejectCrossSite } from "@/server/http/respond";
import { loginBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { login } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Entrar com e-mail e senha. E-mail que não existe e senha errada dão o mesmo `INVALID_CREDENTIALS`;
 * 10 erros seguidos travam a conta por 15 minutos (`ACCOUNT_LOCKED`, com `Retry-After`).
 */
export const POST = handle(async (request: Request) => {
  if (!authMethods().password) throw notFound();
  rejectCrossSite(request);
  enforceLimit(limiters().login, request.headers);
  const body = await readAccountJson(request, loginBody);
  const signedIn = await login(body, readAllClaimTokens(request.headers), getNow(request.headers));
  return json(
    { next: signedIn.next },
    { headers: { "Set-Cookie": sessionCookie(signedIn.sessionToken) } },
  );
});
