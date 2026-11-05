import { and, eq } from "drizzle-orm";
import { authIdentities, type AuthIdentity } from "../db/schema";
import type { Executor } from "./executor";

export type NewIdentity = typeof authIdentities.$inferInsert;
type Provider = AuthIdentity["provider"];

/** A identidade pelo id da pessoa no provedor (o `sub` do Google, o `id` do Facebook). */
export async function findByProvider(
  db: Executor,
  provider: Provider,
  providerUserId: string,
): Promise<AuthIdentity | undefined> {
  const [row] = await db
    .select()
    .from(authIdentities)
    .where(
      and(eq(authIdentities.provider, provider), eq(authIdentities.providerUserId, providerUserId)),
    )
    .limit(1);
  return row;
}

export async function listByUser(db: Executor, userId: string): Promise<AuthIdentity[]> {
  return db
    .select()
    .from(authIdentities)
    .where(eq(authIdentities.userId, userId))
    .orderBy(authIdentities.createdAt);
}

export async function insert(db: Executor, values: NewIdentity): Promise<AuthIdentity> {
  const [row] = await db.insert(authIdentities).values(values).returning();
  return row!;
}

/** Desliga um provedor da conta. `true` se havia o que desligar. */
export async function remove(db: Executor, userId: string, provider: Provider): Promise<boolean> {
  const rows = await db
    .delete(authIdentities)
    .where(and(eq(authIdentities.userId, userId), eq(authIdentities.provider, provider)))
    .returning({ id: authIdentities.id });
  return rows.length > 0;
}
