import { requestJson, type AuthResult } from "../account/auth-api";

/** `POST /api/c/<código>/claim`: abre o convite (e só ele, nunca o `GET` da página, D9). */
export const claimInvite = (code: string, doFetch?: typeof fetch) =>
  requestJson("POST", `/api/c/${encodeURIComponent(code)}/claim`, undefined, doFetch);

/**
 * O que a tela faz com a resposta:
 * - `opened`: o convite é desta pessoa; vai à playlist (com o token novo, se o servidor deu um, para o `localStorage`);
 * - `reload`: o convite já não é o que a página mostrava (foi aberto por outra pessoa, revogado, ou a playlist mudou):
 *   recarrega a página, que mostra o estado de agora;
 * - `limit`: muitas tentativas por hora;
 * - `error`: sem rede ou um erro que não é nada disso.
 */
export type ClaimOutcome =
  | { kind: "opened"; slug: string; claimToken: string | null }
  | { kind: "reload" }
  | { kind: "limit" }
  | { kind: "error" };

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const TOKEN_SHAPE = /^[0-9A-Za-z]{24}$/;

export function claimOutcome(result: AuthResult): ClaimOutcome {
  if (result.ok) {
    const { slug, claimToken } = result.data;
    // O servidor é quem manda, mas o caminho vem para um `location.assign`: só vai um slug no formato certo.
    if (typeof slug !== "string" || !SLUG_SHAPE.test(slug)) return { kind: "error" };
    const token =
      typeof claimToken === "string" && TOKEN_SHAPE.test(claimToken) ? claimToken : null;
    return { kind: "opened", slug, claimToken: token };
  }
  if (result.status === 429) return { kind: "limit" };
  if (result.status === 404 || result.code === "INVITE_USED" || result.code === "LOCKED") {
    return { kind: "reload" };
  }
  return { kind: "error" };
}
