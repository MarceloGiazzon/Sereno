import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { replies, tracks, type Reply } from "../db/schema";
import type { Executor } from "./executor";

// As respostas de quem ouve aos bilhetes (T78). Pertencem a uma faixa; a playlist chega pelo join,
// e toda leitura e todo apagamento passam pela playlist do link de edição (o id de outra não conta).

export async function insert(db: Executor, trackId: string, body: string): Promise<void> {
  await db.insert(replies).values({ trackId, body });
}

/** As respostas da playlist, a mais nova primeiro, até `limit`. */
export async function listByPlaylist(
  db: Executor,
  playlistId: string,
  limit: number,
): Promise<Reply[]> {
  return db
    .select({
      id: replies.id,
      trackId: replies.trackId,
      body: replies.body,
      createdAt: replies.createdAt,
    })
    .from(replies)
    .innerJoin(tracks, eq(tracks.id, replies.trackId))
    .where(eq(tracks.playlistId, playlistId))
    .orderBy(desc(replies.createdAt), desc(replies.id))
    .limit(limit);
}

export async function countByPlaylist(db: Executor, playlistId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(replies)
    .innerJoin(tracks, eq(tracks.id, replies.trackId))
    .where(eq(tracks.playlistId, playlistId));
  return row?.n ?? 0;
}

const tracksOf = (db: Executor, playlistId: string) =>
  db.select({ id: tracks.id }).from(tracks).where(eq(tracks.playlistId, playlistId));

/** Apaga uma resposta **desta playlist**. `false` se ela não existe aqui. */
export async function remove(db: Executor, playlistId: string, replyId: string): Promise<boolean> {
  const rows = await db
    .delete(replies)
    .where(and(eq(replies.id, replyId), inArray(replies.trackId, tracksOf(db, playlistId))))
    .returning({ id: replies.id });
  return rows.length > 0;
}

/** Apaga todas as respostas da playlist. Devolve quantas eram. */
export async function removeAll(db: Executor, playlistId: string): Promise<number> {
  const rows = await db
    .delete(replies)
    .where(inArray(replies.trackId, tracksOf(db, playlistId)))
    .returning({ id: replies.id });
  return rows.length;
}
