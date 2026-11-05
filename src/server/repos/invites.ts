import { and, eq, inArray, isNull } from "drizzle-orm";
import { invites } from "../db/schema";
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
