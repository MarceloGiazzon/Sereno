import { optionalUserId } from "@/server/auth/require";
import { getNow } from "@/server/clock";
import { handle, inviteUsed, locked, notFound } from "@/server/http/errors";
import {
  claimCookie,
  json,
  readAllClaimTokens,
  readListenerToken,
  rejectCrossSite,
} from "@/server/http/respond";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { claimInvite } from "@/server/services/invites";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ code: string }> };

/**
 * Abre o convite (12 · 8.8, 9.4), **só por aqui** (D9): a página `/c/<código>` nunca gasta o convite. Com a sessão, o
 * convite fica ligado à conta; em qualquer caso, a este aparelho, pelo cookie `sereno_i_<slug>`. Saída: `{ slug,
 * claimToken }`, com o `claimToken` nulo se este aparelho ou esta conta já tinha aberto este convite. Já aberto por
 * outra pessoa, 409 `INVITE_USED`; código que não vale (inexistente, revogado, playlist removida), 404; playlist ainda
 * rascunho, 409 `LOCKED`. No modo presente, o convite que se gasta herda o ouvinte do cookie `sereno_l_<slug>` do aparelho
 * (D-029).
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  enforceLimit(limiters().claimInvite, request.headers);
  const { code } = await params;
  const now = getNow(request.headers);
  const result = await claimInvite(
    code,
    {
      userId: await optionalUserId(request.headers, now),
      claimTokens: readAllClaimTokens(request.headers),
      listenerTokenFor: (slug) => readListenerToken(request.headers, slug),
    },
    now,
  );
  switch (result.kind) {
    case "not-found":
      throw notFound();
    case "used":
      throw inviteUsed();
    case "not-published":
      throw locked("error.notPublished");
    case "ok":
      return json(
        { slug: result.slug, claimToken: result.claimToken },
        result.claimToken
          ? { headers: { "Set-Cookie": claimCookie(result.slug, result.claimToken) } }
          : {},
      );
  }
});
