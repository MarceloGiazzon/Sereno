import { eq, inArray } from "drizzle-orm";
import type { PreparedNote } from "../../core/reveal";
import { trackNotes, type TrackNote } from "../db/schema";
import type { Executor } from "./executor";

/** O que `prepareNote()` devolve, mais o texto original. */
export type NoteValues = PreparedNote & { body: string };

/** Por `trackId`. Faixas sem bilhete simplesmente não aparecem. */
export async function getMany(db: Executor, trackIds: string[]): Promise<Map<string, TrackNote>> {
  if (trackIds.length === 0) return new Map();
  const rows = await db.select().from(trackNotes).where(inArray(trackNotes.trackId, trackIds));
  return new Map(rows.map((row) => [row.trackId, row]));
}

/** Sempre grava os campos do embaralhamento juntos: quando o texto muda, a permutação inteira muda. */
export async function upsert(db: Executor, trackId: string, note: NoteValues): Promise<TrackNote> {
  const values = {
    body: note.body,
    mode: note.mode,
    tokens: note.tokens,
    initialOrder: note.initialOrder,
    settleOrder: note.settleOrder,
    tokenIds: note.tokenIds,
    groups: note.groups,
  };
  const [row] = await db
    .insert(trackNotes)
    .values({ trackId, ...values })
    .onConflictDoUpdate({ target: trackNotes.trackId, set: { ...values, updatedAt: new Date() } })
    .returning();
  return row!;
}

export async function remove(db: Executor, trackId: string): Promise<boolean> {
  const rows = await db
    .delete(trackNotes)
    .where(eq(trackNotes.trackId, trackId))
    .returning({ trackId: trackNotes.trackId });
  return rows.length > 0;
}
