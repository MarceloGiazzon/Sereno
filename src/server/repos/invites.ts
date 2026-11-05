import { and, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import { invites, type Invite } from "../db/schema";
import type { Executor } from "./executor";

/**
 * Passa para a conta os convites que este aparelho resgatou sem conta (12 · seção 8.5): só os que ainda
 * não são de ninguém e que estão resgatados. Um convite que já é de **outra** conta nunca muda de dono
 * por aqui. Devolve quantos passaram.
 */
export async function attachClaims(
  db: Executor,
  userId: string,
  claimTokenHashes: string[],
  now: Date,
): Promise<number> {
  if (claimTokenHashes.length === 0) return 0;
  const rows = await db
    .update(invites)
    .set({ claimedUserId: userId, updatedAt: now })
    .where(
      and(
        inArray(invites.claimTokenHash, claimTokenHashes),
        isNull(invites.claimedUserId),
        eq(invites.status, "claimed"),
      ),
    )
    .returning({ id: invites.id });
  return rows.length;
}

export type NewInvite = typeof invites.$inferInsert;

export async function insert(db: Executor, values: NewInvite): Promise<Invite> {
  const [row] = await db.insert(invites).values(values).returning();
  return row!;
}

/**
 * O convite **resgatado** desta playlist que dá acesso a quem pede: o da conta logada (`claimedUserId`) ou o do aparelho
 * (`claimTokenHash`, o hash do cookie `sereno_i_<slug>`). Revogado ou ainda pendente não vale, e um convite de outra
 * playlist nunca casa (`playlist_id`). O `OR` só leva os lados que existem; sem nenhum, não há o que procurar.
 */
export async function findClaimedFor(
  db: Executor,
  playlistId: string,
  who: { userId: string | null; claimTokenHash: string | null },
): Promise<Invite | undefined> {
  const sides: SQL[] = [];
  if (who.userId) sides.push(eq(invites.claimedUserId, who.userId));
  if (who.claimTokenHash) sides.push(eq(invites.claimTokenHash, who.claimTokenHash));
  if (sides.length === 0) return undefined;
  const [row] = await db
    .select()
    .from(invites)
    .where(and(eq(invites.playlistId, playlistId), eq(invites.status, "claimed"), or(...sides)))
    .limit(1);
  return row;
}
