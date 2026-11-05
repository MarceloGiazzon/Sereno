import { db } from "../db/client";
import { unauthenticated } from "../http/errors";
import { readSessionToken } from "../http/respond";
import { resolveSession } from "./sessions";

/**
 * A conta de uma rota de `/api/me/*`: a da sessão do pedido, ou `401 UNAUTHENTICATED`. Não depende de quais formas
 * de entrar a instância tem hoje: quem já está logado continua podendo ver, mudar e apagar a própria conta.
 */
export async function requireUser(headers: Headers, now: Date) {
  const found = await resolveSession(db, readSessionToken(headers), now);
  if (!found) throw unauthenticated();
  return found;
}

/** A conta da sessão do pedido, se houver: `null` sem sessão (quem cria sem conta segue como sempre). */
export async function optionalUserId(headers: Headers, now: Date): Promise<string | null> {
  const found = await resolveSession(db, readSessionToken(headers), now);
  return found?.user.id ?? null;
}
