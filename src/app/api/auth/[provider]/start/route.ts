import { safeNextPath } from "@/core/auth";
import { resolveSession } from "@/server/auth/sessions";
import { newPkce, oauthCookie, redirectUri } from "@/server/auth/oauth";
import { providerFor } from "@/server/auth/providers";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { handle, notFound } from "@/server/http/errors";
import { NO_STORE, readSessionToken } from "@/server/http/respond";
import { enforceLimit, limiters } from "@/server/security/limiters";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ provider: string }> };

function redirect(location: string, cookie?: string): Response {
  const headers = new Headers({ Location: location, "Cache-Control": NO_STORE });
  if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

/**
 * Começa o login com Google ou Facebook: guarda `state`, `verifier` (PKCE), o provedor, o modo e o `next` no cookie
 * `sereno_oauth` (HttpOnly, 10 minutos, só em `/api/auth`) e manda a pessoa ao provedor. Provedor desconhecido ou
 * não configurado: 404. `mode=link` (“Ligar o Google” em Conta) exige uma sessão.
 */
export const GET = handle(async (request: Request, context: Context) => {
  const provider = providerFor((await context.params).provider);
  if (!provider) throw notFound();
  enforceLimit(limiters().oauthStart, request.headers);

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
  const next = safeNextPath(url.searchParams.get("next"));

  if (mode === "link") {
    const session = await resolveSession(
      db,
      readSessionToken(request.headers),
      getNow(request.headers),
    );
    if (!session) return redirect("/entrar");
  }

  const { verifier, challenge, state } = newPkce();
  const location = provider.authorizeUrl({
    state,
    challenge,
    redirectUri: redirectUri(provider.id),
  });
  return redirect(location, oauthCookie({ state, verifier, provider: provider.id, mode, next }));
});
