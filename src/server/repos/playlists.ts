import { and, count, desc, eq, isNull } from "drizzle-orm";
import { playlists, type Playlist } from "../db/schema";
import type { Executor } from "./executor";

export type NewPlaylist = typeof playlists.$inferInsert;
/** Campos que podem mudar. O token de edição, o id e as datas de controle não mudam por aqui. */
export type PlaylistPatch = Partial<
  Omit<NewPlaylist, "id" | "editTokenHash" | "createdAt" | "updatedAt">
>;

export async function findById(db: Executor, id: string): Promise<Playlist | undefined> {
  const [row] = await db.select().from(playlists).where(eq(playlists.id, id)).limit(1);
  return row;
}

/** A playlist `id` **se** é desta conta: o id de outra pessoa dá o mesmo `undefined` de um id que não existe. */
export async function findOwned(
  db: Executor,
  id: string,
  ownerUserId: string,
): Promise<Playlist | undefined> {
  const [row] = await db
    .select()
    .from(playlists)
    .where(and(eq(playlists.id, id), eq(playlists.ownerUserId, ownerUserId)))
    .limit(1);
  return row;
}

/** Como `findOwned`, com trava para quem vai mudar a playlist. Só dentro de `db.transaction`. */
export async function lockOwned(
  db: Executor,
  id: string,
  ownerUserId: string,
): Promise<Playlist | undefined> {
  const [row] = await db
    .select()
    .from(playlists)
    .where(and(eq(playlists.id, id), eq(playlists.ownerUserId, ownerUserId)))
    .limit(1)
    .for("update");
  return row;
}

/** Dá a playlist a uma conta, **só se ainda não tem dono**. `undefined` se já tinha (de qualquer conta). */
export async function setOwner(
  db: Executor,
  id: string,
  ownerUserId: string,
): Promise<Playlist | undefined> {
  const [row] = await db
    .update(playlists)
    .set({ ownerUserId, updatedAt: new Date() })
    .where(and(eq(playlists.id, id), isNull(playlists.ownerUserId)))
    .returning();
  return row;
}

export async function findByEditTokenHash(
  db: Executor,
  editTokenHash: string,
): Promise<Playlist | undefined> {
  const [row] = await db
    .select()
    .from(playlists)
    .where(eq(playlists.editTokenHash, editTokenHash))
    .limit(1);
  return row;
}

/**
 * Para quem vai mudar a playlist: segura a linha até o fim da transação. Duas mutações da mesma
 * playlist (o limite de 60 faixas, a posição da próxima, a ordem) passam a ser uma de cada vez, e
 * um ouvinte que começa no modo presente espera, porque a chave estrangeira também trava a linha.
 * Só faz sentido dentro de `db.transaction`.
 */
export async function lockByEditTokenHash(
  db: Executor,
  editTokenHash: string,
): Promise<Playlist | undefined> {
  const [row] = await db
    .select()
    .from(playlists)
    .where(eq(playlists.editTokenHash, editTokenHash))
    .limit(1)
    .for("update");
  return row;
}

/** Como `lockByEditTokenHash`, mas pelo id (a moderação). Só dentro de `db.transaction`. */
export async function lockById(db: Executor, id: string): Promise<Playlist | undefined> {
  const [row] = await db
    .select()
    .from(playlists)
    .where(eq(playlists.id, id))
    .limit(1)
    .for("update");
  return row;
}

/** As removidas pela moderação, a mais recente primeiro. */
export async function listRemoved(db: Executor): Promise<Playlist[]> {
  return db
    .select()
    .from(playlists)
    .where(eq(playlists.status, "removed"))
    .orderBy(desc(playlists.removedAt));
}

export async function findBySlug(db: Executor, slug: string): Promise<Playlist | undefined> {
  const [row] = await db.select().from(playlists).where(eq(playlists.slug, slug)).limit(1);
  return row;
}

export async function insert(db: Executor, values: NewPlaylist): Promise<Playlist> {
  const [row] = await db.insert(playlists).values(values).returning();
  return row!;
}

/** Atualiza `updatedAt` sozinho. Devolve `undefined` se a playlist não existe. */
export async function update(
  db: Executor,
  id: string,
  patch: PlaylistPatch,
): Promise<Playlist | undefined> {
  const [row] = await db
    .update(playlists)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(playlists.id, id))
    .returning();
  return row;
}

/** Quantas playlists a conta criou (as removidas pela moderação também contam: são dela). */
export async function countOwned(db: Executor, ownerUserId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(playlists)
    .where(eq(playlists.ownerUserId, ownerUserId));
  return row?.n ?? 0;
}

/** Apaga todas as playlists da conta (apagar a conta, R26-6). Devolve quantas. */
export async function removeOwnedBy(db: Executor, ownerUserId: string): Promise<number> {
  const rows = await db
    .delete(playlists)
    .where(eq(playlists.ownerUserId, ownerUserId))
    .returning({ id: playlists.id });
  return rows.length;
}

/** Apaga a playlist e, em cascata, faixas, bilhetes, textos, ouvintes, inscrições e denúncias. */
export async function remove(db: Executor, id: string): Promise<boolean> {
  const rows = await db
    .delete(playlists)
    .where(eq(playlists.id, id))
    .returning({ id: playlists.id });
  return rows.length > 0;
}
