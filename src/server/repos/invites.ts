import { and, asc, count, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import { invites, users, type Invite } from "../db/schema";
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

export type InvitePatch = Partial<
  Pick<
    Invite,
    | "label"
    | "status"
    | "claimedAt"
    | "claimedUserId"
    | "claimTokenHash"
    | "listenerId"
    | "updatedAt"
  >
>;

/** Os convites de uma playlist de uma vez. O `code` é gerado por quem chama (`newToken()`). */
export async function insertMany(db: Executor, values: NewInvite[]): Promise<Invite[]> {
  if (values.length === 0) return [];
  return db.insert(invites).values(values).returning();
}

/** Quantos convites a playlist tem (de qualquer estado: o teto de 200 conta todos). */
export async function countByPlaylist(db: Executor, playlistId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(invites)
    .where(eq(invites.playlistId, playlistId));
  return row?.n ?? 0;
}

/** O convite de um código, **sem** trava (a página só lê). */
export async function findByCode(db: Executor, code: string): Promise<Invite | undefined> {
  const [row] = await db.select().from(invites).where(eq(invites.code, code)).limit(1);
  return row;
}

/** O convite de um código, com trava: duas pessoas abrindo o mesmo código ao mesmo tempo passam uma de cada vez. */
export async function lockByCode(db: Executor, code: string): Promise<Invite | undefined> {
  const [row] = await db
    .select()
    .from(invites)
    .where(eq(invites.code, code))
    .limit(1)
    .for("update");
  return row;
}

/** O convite `id` **se** é desta playlist (o de outra dá o mesmo `undefined` de um que não existe), com trava. */
export async function lockInPlaylist(
  db: Executor,
  playlistId: string,
  id: string,
): Promise<Invite | undefined> {
  const [row] = await db
    .select()
    .from(invites)
    .where(and(eq(invites.id, id), eq(invites.playlistId, playlistId)))
    .limit(1)
    .for("update");
  return row;
}

export async function update(
  db: Executor,
  id: string,
  patch: InvitePatch,
): Promise<Invite | undefined> {
  const [row] = await db.update(invites).set(patch).where(eq(invites.id, id)).returning();
  return row;
}

export type InviteWithClaimer = { invite: Invite; claimerName: string | null };

/**
 * Os convites da playlist, do mais antigo ao mais novo, com o nome da conta que abriu (se foi uma conta). É o que o
 * editor mostra a quem cria (R26-7); quem ouve nunca passa por aqui.
 */
export async function listByPlaylist(
  db: Executor,
  playlistId: string,
): Promise<InviteWithClaimer[]> {
  const rows = await db
    .select({ invite: invites, claimerName: users.displayName })
    .from(invites)
    .leftJoin(users, eq(users.id, invites.claimedUserId))
    .where(eq(invites.playlistId, playlistId))
    .orderBy(asc(invites.createdAt), asc(invites.id));
  return rows;
}
