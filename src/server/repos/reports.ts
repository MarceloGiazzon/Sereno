import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { playlists, reports, type Playlist } from "../db/schema";
import type { Executor } from "./executor";

export type NewReport = Pick<typeof reports.$inferInsert, "playlistId" | "reason" | "details">;

export async function insert(db: Executor, values: NewReport): Promise<void> {
  await db.insert(reports).values(values);
}

export interface OpenReport {
  id: string;
  reason: (typeof reports.$inferSelect)["reason"];
  details: string | null;
  createdAt: Date;
  playlist: Playlist;
}

/** As denúncias ainda não resolvidas, a mais antiga primeiro (a ordem em que chegaram). */
export async function listOpen(db: Executor, limit: number): Promise<OpenReport[]> {
  return db
    .select({
      id: reports.id,
      reason: reports.reason,
      details: reports.details,
      createdAt: reports.createdAt,
      playlist: playlists,
    })
    .from(reports)
    .innerJoin(playlists, eq(playlists.id, reports.playlistId))
    .where(isNull(reports.resolvedAt))
    .orderBy(asc(reports.createdAt), asc(reports.id))
    .limit(limit);
}

export async function countOpen(db: Executor): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reports)
    .where(isNull(reports.resolvedAt));
  return row?.n ?? 0;
}

/**
 * Marca como resolvida uma denúncia **desta playlist** (o id de outra não conta). Resolver de novo
 * não muda a data da primeira vez. `false` se a denúncia não existe nesta playlist.
 */
export async function resolve(
  db: Executor,
  playlistId: string,
  reportId: string,
  at: Date,
): Promise<boolean> {
  const rows = await db
    .update(reports)
    .set({ resolvedAt: sql`coalesce(${reports.resolvedAt}, ${at.toISOString()}::timestamptz)` })
    .where(and(eq(reports.id, reportId), eq(reports.playlistId, playlistId)))
    .returning({ id: reports.id });
  return rows.length > 0;
}
