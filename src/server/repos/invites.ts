import { and, asc, count, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { invites, playlists, users, type Invite, type Playlist } from "../db/schema";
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
  return findClaimedForAny(db, playlistId, {
    userId: who.userId,
    claimTokenHashes: who.claimTokenHash ? [who.claimTokenHash] : [],
  });
}

/**
 * O mesmo, para um aparelho com **vários** tokens (os cookies `sereno_i_*` de todas as playlists que ele abriu): vale se
 * algum deles é de um convite resgatado desta playlist. É o que o resgate usa para não gastar um segundo convite (D-028).
 */
export async function findClaimedForAny(
  db: Executor,
  playlistId: string,
  who: { userId: string | null; claimTokenHashes: readonly string[] },
): Promise<Invite | undefined> {
  const sides: SQL[] = [];
  if (who.userId) sides.push(eq(invites.claimedUserId, who.userId));
  if (who.claimTokenHashes.length > 0) {
    sides.push(inArray(invites.claimTokenHash, [...who.claimTokenHashes]));
  }
  if (sides.length === 0) return undefined;
  const [row] = await db
    .select()
    .from(invites)
    .where(and(eq(invites.playlistId, playlistId), eq(invites.status, "claimed"), or(...sides)))
    // Uma conta pode ter dois convites resgatados da mesma playlist (um de cada aparelho, depois do login): sem ordem,
    // o escolhido (e o dia do modo presente) poderia mudar de um pedido para outro. Vale o mais antigo.
    .orderBy(asc(invites.claimedAt), asc(invites.id))
    .limit(1);
  return row;
}

/**
 * Serializa os resgates **de uma mesma playlist** até o fim da transação (D-032, itens 1 e 2): dois convites abertos
 * quase juntos pela mesma pessoa não se enxergam pelas travas de linha, e cada um acharia que ela ainda não tem acesso.
 * A trava é consultiva (não toca em linha nenhuma), então não entra na ordem de travas do editor. Colisão entre dois
 * ids só faz duas playlists esperarem uma pela outra, sem erro.
 */
export async function lockClaimsOf(db: Executor, playlistId: string): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${"invite-claim:" + playlistId}))`);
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

/** O convite desta playlist que já aponta para o ouvinte (`listener_id`), se há um (T138: um ouvinte, um convite). */
export async function findByListener(
  db: Executor,
  playlistId: string,
  listenerId: string,
): Promise<Invite | undefined> {
  const [row] = await db
    .select()
    .from(invites)
    .where(and(eq(invites.playlistId, playlistId), eq(invites.listenerId, listenerId)))
    .limit(1);
  return row;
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

/** O teto da lista “Recebidas”: ninguém tem tantas, e o que passa disso nem chega à tela. */
export const MAX_RECEIVED_LIST = 200;

/**
 * Os convites **abertos** por esta conta, de playlists **no ar** (publicada ou pausada), com a playlist, o mais recente
 * primeiro. Revogado não entra (já não vale), nem o de rascunho ou removida. Uma playlist com dois convites desta conta
 * (D-028) aparece uma vez, com o mais recente.
 */
export async function listReceivedBy(
  db: Executor,
  userId: string,
): Promise<Array<{ playlist: Playlist; claimedAt: Date }>> {
  const rows = await db
    .select({ playlist: playlists, claimedAt: invites.claimedAt })
    .from(invites)
    .innerJoin(playlists, eq(playlists.id, invites.playlistId))
    .where(
      and(
        eq(invites.claimedUserId, userId),
        eq(invites.status, "claimed"),
        inArray(playlists.status, ["published", "paused"]),
      ),
    )
    .orderBy(desc(invites.claimedAt), desc(invites.id))
    .limit(MAX_RECEIVED_LIST);
  const seen = new Set<string>();
  const list: Array<{ playlist: Playlist; claimedAt: Date }> = [];
  for (const row of rows) {
    if (seen.has(row.playlist.id) || row.claimedAt === null) continue;
    seen.add(row.playlist.id);
    list.push({ playlist: row.playlist, claimedAt: row.claimedAt });
  }
  return list;
}
