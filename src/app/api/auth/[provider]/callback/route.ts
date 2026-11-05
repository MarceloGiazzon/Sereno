import { safeNextPath } from "@/core/auth";
import { getLocale } from "@/i18n";
import { clearOauthCookie, readOauthCookie, redirectUri } from "@/server/auth/oauth";
import { providerFor } from "@/server/auth/providers";
import { resolveSession, sessionCookie } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { handle, notFound } from "@/server/http/errors";
import { NO_STORE, readAllClaimTokens, readSessionToken } from "@/server/http/respond";
import { safeEqual } from "@/server/security/tokens";
import { linkIdentity, signInWithProfile } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ provider: string }> };

/** Um redirecionamento que **sempre** apaga o cookie da ida e volta (ele já cumpriu o papel). */
function finish(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": NO_STORE });
  headers.append("Set-Cookie", clearOauthCookie());
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

/**
 * A volta do Google ou do Facebook (12 · 8.4). Confere o `state` do cookie com o da URL, troca o `code` pelo token (com o
 * `verifier`), lê o perfil e aplica as regras de `signInWithProfile` (modo `login`) ou `linkIdentity` (modo `link`).
 * Qualquer problema vira um redirecionamento com `?erro=<código>`: a pessoa nunca fica numa tela de erro em JSON.
 * O que se registra em log é só o provedor e o motivo, nunca o código, o token, o perfil ou o erro inteiro.
 */
export const GET = handle(async (request: Request, context: Context) => {
  const provider = providerFor((await context.params).provider);
  if (!provider) throw notFound();

  const url = new URL(request.url);
  const saved = readOauthCookie(request.headers);
  const mode = saved?.mode ?? "login";
  const fail = (code: string, withProvider = false) => {
    const base = mode === "link" ? "/conta" : "/entrar";
    const extra = withProvider ? `&provedor=${provider.id}` : "";
    return finish(`${base}?erro=${code}${extra}`);
  };

  if (url.searchParams.get("error")) return fail("cancelado"); // a pessoa recusou no provedor

  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  if (
    !saved ||
    saved.provider !== provider.id ||
    !state ||
    !safeEqual(saved.state, state) ||
    !code
  ) {
    return fail("state"); // outra janela, cookie vencido ou um pedido forjado (CSRF de login)
  }

  try {
    const token = await provider.exchange({
      code,
      verifier: saved.verifier,
      redirectUri: redirectUri(provider.id),
    });
    const profile = await provider.profile(token);
    const now = getNow(request.headers);

    if (saved.mode === "link") {
      const session = await resolveSession(db, readSessionToken(request.headers), now);
      if (!session) return finish("/entrar");
      const outcome = await linkIdentity(session.user.id, provider.id, profile, now);
      if (outcome === "in-use") return fail("identidade-em-uso", true);
      if (outcome === "provider-taken") return fail("provedor-ja-ligado", true);
      return finish("/conta");
    }

    const outcome = await signInWithProfile(
      provider.id,
      profile,
      {
        locale: getLocale(request.headers),
        claimTokens: readAllClaimTokens(request.headers),
        next: saved.next,
      },
      now,
    );
    if (outcome.kind === "email-in-use") return fail("email-em-uso", true);
    return finish(safeNextPath(outcome.signedIn.next), [
      sessionCookie(outcome.signedIn.sessionToken),
    ]);
  } catch {
    console.error("oauth: falhou", { provider: provider.id });
    return fail("provedor", true);
  }
});
