import { and, count, eq } from "drizzle-orm";
import { listeners, type Listener } from "../db/schema";
import type { Executor } from "./executor";

export type NewListener = Pick<typeof listeners.$inferInsert, "playlistId" | "tokenHash"> & {
  /** Padrão: agora, no banco. */
  startedAt?: Date;
};

/** Restrito à playlist: o cookie de um ouvinte não vale em outra playlist. */
export async function findByTokenHash(
  db: Executor,
  playlistId: string,
  tokenHash: string,
): Promise<Listener | undefined> {
  const [row] = await db
    .select()
    .from(listeners)
    .where(and(eq(listeners.playlistId, playlistId), eq(listeners.tokenHash, tokenHash)))
    .limit(1);
  return row;
}

/** O ouvinte `id` **se** é desta playlist (o convite do modo presente aponta para ele, T131). */
export async function findById(
  db: Executor,
  playlistId: string,
  id: string,
): Promise<Listener | undefined> {
  const [row] = await db
    .select()
    .from(listeners)
    .where(and(eq(listeners.playlistId, playlistId), eq(listeners.id, id)))
    .limit(1);
  return row;
}

export async function insert(db: Executor, values: NewListener): Promise<Listener> {
  const [row] = await db.insert(listeners).values(values).returning();
  return row!;
}

/** O início de cada ouvinte, do mais antigo ao mais novo (entrada de `maxReachedPosition`). */
export async function listStarts(db: Executor, playlistId: string): Promise<Date[]> {
  const rows = await db
    .select({ startedAt: listeners.startedAt })
    .from(listeners)
    .where(eq(listeners.playlistId, playlistId))
    .orderBy(listeners.startedAt);
  return rows.map((row) => row.startedAt);
}

export async function countByPlaylist(db: Executor, playlistId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(listeners)
    .where(eq(listeners.playlistId, playlistId));
  return row?.n ?? 0;
}
