import { eq } from "drizzle-orm";
import { sessions, users, type Session, type User } from "../db/schema";
import type { Executor } from "./executor";

export type NewSession = typeof sessions.$inferInsert;

export async function insert(db: Executor, values: NewSession): Promise<Session> {
  const [row] = await db.insert(sessions).values(values).returning();
  return row!;
}

/** A sessão e a conta dela, pelo hash do token. `undefined` se não existe. */
export async function findWithUser(
  db: Executor,
  tokenHash: string,
): Promise<{ session: Session; user: User } | undefined> {
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);
  return row;
}

/** Renova o vencimento. Só `lastSeenAt` e `expiresAt` mudam. */
export async function touch(
  db: Executor,
  id: string,
  lastSeenAt: Date,
  expiresAt: Date,
): Promise<void> {
  await db.update(sessions).set({ lastSeenAt, expiresAt }).where(eq(sessions.id, id));
}

export async function remove(db: Executor, id: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, id));
}

/** Sair deste aparelho: apaga a sessão do token. `true` se havia o que apagar. */
export async function removeByTokenHash(db: Executor, tokenHash: string): Promise<boolean> {
  const rows = await db
    .delete(sessions)
    .where(eq(sessions.tokenHash, tokenHash))
    .returning({ id: sessions.id });
  return rows.length > 0;
}

/** Sair de todos os aparelhos, ou depois de trocar a senha. Devolve quantas sessões caíram. */
export async function removeAllForUser(db: Executor, userId: string): Promise<number> {
  const rows = await db
    .delete(sessions)
    .where(eq(sessions.userId, userId))
    .returning({ id: sessions.id });
  return rows.length;
}
