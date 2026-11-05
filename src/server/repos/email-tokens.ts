import { and, eq, gt, isNull, count } from "drizzle-orm";
import { emailTokens, type EmailToken } from "../db/schema";
import type { Executor } from "./executor";

export type NewEmailToken = typeof emailTokens.$inferInsert;
type Kind = EmailToken["kind"];

export async function insertToken(db: Executor, values: NewEmailToken): Promise<EmailToken> {
  const [row] = await db.insert(emailTokens).values(values).returning();
  return row!;
}

/**
 * Gasta o token, de uma vez: só devolve a linha se ele é deste tipo, ainda não foi usado e não venceu.
 * Dois cliques ao mesmo tempo: um recebe a linha, o outro `undefined`.
 */
export async function consumeToken(
  db: Executor,
  tokenHash: string,
  kind: Kind,
  now: Date,
): Promise<EmailToken | undefined> {
  const [row] = await db
    .update(emailTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(emailTokens.tokenHash, tokenHash),
        eq(emailTokens.kind, kind),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, now),
      ),
    )
    .returning();
  return row;
}

/** Pedir um token novo invalida os anteriores do mesmo tipo que ainda não foram usados. */
export async function invalidateUnused(
  db: Executor,
  userId: string,
  kind: Kind,
  now: Date,
): Promise<void> {
  await db
    .update(emailTokens)
    .set({ usedAt: now })
    .where(
      and(eq(emailTokens.userId, userId), eq(emailTokens.kind, kind), isNull(emailTokens.usedAt)),
    );
}

/** Quantos e-mails deste tipo a conta pediu desde `since` (usados ou não): o freio do reenvio. */
export async function countRecent(
  db: Executor,
  userId: string,
  kind: Kind,
  since: Date,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(emailTokens)
    .where(
      and(
        eq(emailTokens.userId, userId),
        eq(emailTokens.kind, kind),
        gt(emailTokens.createdAt, since),
      ),
    );
  return row?.n ?? 0;
}

/** Apaga todos os tokens da conta (o Google assumindo uma conta que não foi verificada, R26-2). */
export async function removeAllForUser(db: Executor, userId: string): Promise<void> {
  await db.delete(emailTokens).where(eq(emailTokens.userId, userId));
}
