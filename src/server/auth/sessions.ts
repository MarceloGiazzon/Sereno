import type { Executor } from "../repos/executor";
import * as sessionsRepo from "../repos/sessions";
import { env } from "../env";
import { SESSION_COOKIE } from "../http/respond";
import { hashToken, isToken, newToken } from "../security/tokens";

export { SESSION_COOKIE };

const DAY_MS = 86_400_000;
/** Vence com 30 dias sem uso (R26-4). */
export const IDLE_DAYS = 30;
/** E com 365 dias de qualquer jeito, mesmo em uso (R26-4). */
export const MAX_DAYS = 365;

/**
 * Abre uma sessão e devolve o token (que vai só no cookie; no banco fica o hash). **Sempre um token
 * novo** a cada login: nunca reaproveite o de antes (fixação de sessão).
 */
export async function createSession(x: Executor, userId: string, now: Date): Promise<string> {
  const token = newToken();
  await sessionsRepo.insert(x, {
    userId,
    tokenHash: hashToken(token),
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + IDLE_DAYS * DAY_MS),
  });
  return token;
}

/**
 * A sessão e a conta dela, ou `null`. Renova o vencimento no máximo uma vez por dia (pouca escrita no
 * banco, que é a cota grátis da Neon), nunca além de `createdAt + 365 dias`. Um token com a forma errada
 * nem vai ao banco; uma sessão vencida é apagada.
 */
export async function resolveSession(x: Executor, token: string | undefined, now: Date) {
  if (!token || !isToken(token)) return null;
  const found = await sessionsRepo.findWithUser(x, hashToken(token));
  if (!found) return null;
  const { session, user } = found;
  const hardLimit = session.createdAt.getTime() + MAX_DAYS * DAY_MS;
  if (session.expiresAt <= now || now.getTime() >= hardLimit) {
    await sessionsRepo.remove(x, session.id);
    return null;
  }
  if (now.getTime() - session.lastSeenAt.getTime() > DAY_MS) {
    const expires = Math.min(now.getTime() + IDLE_DAYS * DAY_MS, hardLimit);
    const renewed = { ...session, lastSeenAt: now, expiresAt: new Date(expires) };
    await sessionsRepo.touch(x, session.id, renewed.lastSeenAt, renewed.expiresAt);
    return { session: renewed, user };
  }
  return { session, user };
}

/** Sair deste aparelho: apaga a sessão. Token ausente, com a forma errada ou desconhecido não é erro. */
export async function endSession(x: Executor, token: string | undefined): Promise<void> {
  if (!token || !isToken(token)) return;
  await sessionsRepo.removeByTokenHash(x, hashToken(token));
}

/** 400 dias, o teto que os navegadores aceitam: quem decide o vencimento de verdade é o servidor. */
const COOKIE_MAX_AGE = 34_560_000;

const secure = () => (env().publicUrl.startsWith("https") ? "; Secure" : "");

/** O `Set-Cookie` que abre a sessão no navegador. */
export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${secure()}`;
}

/** O `Set-Cookie` que apaga o cookie da sessão. */
export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure()}`;
}
