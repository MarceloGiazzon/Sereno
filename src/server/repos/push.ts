import { and, eq, sql } from "drizzle-orm";
import {
  listeners,
  playlists,
  pushSubscriptions,
  tracks,
  type Playlist,
  type PushSubscriptionRow,
} from "../db/schema";
import type { Executor } from "./executor";

export interface NewSubscription {
  playlistId: string;
  listenerId: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
  /** Quantas faixas já estavam liberadas ao assinar: o passado não gera aviso. */
  lastNotifiedPosition: number;
}

/**
 * Uma assinatura por `endpoint` (o navegador dá um por aparelho): assinar de novo, inclusive outra
 * playlist, atualiza a linha existente e zera as falhas.
 */
export async function upsert(db: Executor, values: NewSubscription): Promise<void> {
  await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        playlistId: values.playlistId,
        listenerId: values.listenerId,
        p256dh: values.p256dh,
        auth: values.auth,
        lastNotifiedPosition: values.lastNotifiedPosition,
        failedCount: 0,
      },
    });
}

/** Só apaga se a assinatura for desta playlist. */
export async function removeByEndpoint(
  db: Executor,
  playlistId: string,
  endpoint: string,
): Promise<boolean> {
  const rows = await db
    .delete(pushSubscriptions)
    .where(
      and(eq(pushSubscriptions.playlistId, playlistId), eq(pushSubscriptions.endpoint, endpoint)),
    )
    .returning({ id: pushSubscriptions.id });
  return rows.length > 0;
}

export async function removeById(db: Executor, id: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
}

export async function findByEndpoint(
  db: Executor,
  endpoint: string,
): Promise<PushSubscriptionRow | undefined> {
  const [row] = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint))
    .limit(1);
  return row;
}

export interface PendingSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  lastNotifiedPosition: number;
  playlist: Playlist;
  /** Modo presente: o início do ouvinte desta assinatura. `null` no calendário fixo. */
  listenerStartedAt: Date | null;
  trackCount: number;
}

/**
 * As assinaturas que ainda podem receber aviso: playlist publicada e menos avisos do que faixas.
 * Quem já foi avisado de todas fica de fora; se há faixa nova de verdade, o serviço decide.
 */
export async function listPending(db: Executor): Promise<PendingSubscription[]> {
  const trackCount = sql<number>`(select count(*)::int from ${tracks} where ${tracks.playlistId} = ${playlists.id})`;
  return db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
      lastNotifiedPosition: pushSubscriptions.lastNotifiedPosition,
      playlist: playlists,
      listenerStartedAt: listeners.startedAt,
      trackCount,
    })
    .from(pushSubscriptions)
    .innerJoin(playlists, eq(playlists.id, pushSubscriptions.playlistId))
    .leftJoin(listeners, eq(listeners.id, pushSubscriptions.listenerId))
    .where(
      and(
        eq(playlists.status, "published"),
        sql`${pushSubscriptions.lastNotifiedPosition} < ${trackCount}`,
      ),
    );
}

/** O aviso saiu: guarda até onde foi e zera as falhas. */
export async function markNotified(db: Executor, id: string, position: number): Promise<void> {
  await db
    .update(pushSubscriptions)
    .set({ lastNotifiedPosition: position, failedCount: 0 })
    .where(eq(pushSubscriptions.id, id));
}

/** Soma uma falha e devolve o total (0 se a assinatura já não existe). */
export async function bumpFailed(db: Executor, id: string): Promise<number> {
  const [row] = await db
    .update(pushSubscriptions)
    .set({ failedCount: sql`${pushSubscriptions.failedCount} + 1` })
    .where(eq(pushSubscriptions.id, id))
    .returning({ failedCount: pushSubscriptions.failedCount });
  return row?.failedCount ?? 0;
}
