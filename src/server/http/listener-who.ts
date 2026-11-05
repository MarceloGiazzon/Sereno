import { resolveSession } from "../auth/sessions";
import { db } from "../db/client";
import type { ListenerWho } from "../services/access";
import { readClaimToken, readSessionToken } from "./respond";

/**
 * Quem pede uma página ou rota do ouvinte (12 · 11.7): a conta da sessão e o token do aparelho para **esta** playlist,
 * lidos dos cookies do pedido. Sem os cookies não vai ao banco. Nada do que o navegador manda no corpo ou na URL conta.
 */
export async function listenerWhoFrom(
  headers: Headers,
  slug: string,
  now: Date,
): Promise<ListenerWho> {
  const session = await resolveSession(db, readSessionToken(headers), now);
  return {
    userId: session?.user.id ?? null,
    claimToken: readClaimToken(headers, slug) ?? null,
  };
}
