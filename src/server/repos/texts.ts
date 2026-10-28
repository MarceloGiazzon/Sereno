import { and, eq, inArray } from "drizzle-orm";
import { trackTexts, type TrackText } from "../db/schema";
import type { Executor } from "./executor";

export type TextKind = TrackText["kind"];

export async function getMany(db: Executor, trackIds: string[]): Promise<TrackText[]> {
  if (trackIds.length === 0) return [];
  return db.select().from(trackTexts).where(inArray(trackTexts.trackId, trackIds));
}

/** Um texto de cada tipo por faixa: gravar de novo o mesmo `kind` substitui o anterior. */
export async function upsert(
  db: Executor,
  trackId: string,
  kind: TextKind,
  lang: string,
  body: string,
): Promise<TrackText> {
  const [row] = await db
    .insert(trackTexts)
    .values({ trackId, kind, lang, body })
    .onConflictDoUpdate({
      target: [trackTexts.trackId, trackTexts.kind],
      set: { lang, body, updatedAt: new Date() },
    })
    .returning();
  return row!;
}

export async function remove(db: Executor, trackId: string, kind: TextKind): Promise<boolean> {
  const rows = await db
    .delete(trackTexts)
    .where(and(eq(trackTexts.trackId, trackId), eq(trackTexts.kind, kind)))
    .returning({ id: trackTexts.id });
  return rows.length > 0;
}
