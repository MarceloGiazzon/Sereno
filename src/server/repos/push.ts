import { and, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import { listeners, playlists, pushSubscriptions, tracks, type Playlist } from "../db/schema";
import type { Executor } from "./executor";

export interface NewSubscription {
  playlistId: string;
  listenerId: string | null;
  /** O convite resgatado pelo qual o aviso foi pedido (T131): revogar ou reabrir o convite apaga o aviso. */
  inviteId?: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
  /** A língua da interface de quem assina: o aviso sai nela. */
  locale: string;
  /** Quantas faixas já estavam liberadas ao assinar: o passado não gera aviso. */
  lastNotifiedPosition: number;
}

/**
 * Uma assinatura por playlist e `endpoint` (o navegador dá um endpoint por aparelho, e o mesmo
 * aparelho pode assinar várias playlists): assinar de novo a mesma playlist atualiza a linha e zera as
 * falhas; assinar outra playlist cria outra linha.
 */
export async function upsert(db: Executor, values: NewSubscription): Promise<void> {
  await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({
      target: [pushSubscriptions.playlistId, pushSubscriptions.endpoint],
      set: {
        listenerId: values.listenerId,
        inviteId: values.inviteId ?? null,
        p256dh: values.p256dh,
        auth: values.auth,
        locale: values.locale,
        lastNotifiedPosition: values.lastNotifiedPosition,
        failedCount: 0,
        failingSince: null,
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

/** Tira os avisos pedidos por um convite (ele foi revogado ou reaberto: quem o tinha perde o acesso e os avisos, R26-9). */
export async function removeByInvite(db: Executor, inviteId: string): Promise<number> {
  const rows = await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.inviteId, inviteId))
    .returning({ id: pushSubscriptions.id });
  return rows.length;
}

/** Tira todas as assinaturas de aviso de uma playlist (ela passou a ser só para convidados). Devolve quantas. */
export async function removeByPlaylist(db: Executor, playlistId: string): Promise<number> {
  const rows = await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.playlistId, playlistId))
    .returning({ id: pushSubscriptions.id });
  return rows.length;
}

export async function removeById(db: Executor, id: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
}

export interface PendingSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  locale: string;
  lastNotifiedPosition: number;
  /** Falhas seguidas até agora (zera quando um envio dá certo). */
  failedCount: number;
  playlist: Playlist;
  /** Modo presente: o início do ouvinte desta assinatura. `null` no calendário fixo. */
  listenerStartedAt: Date | null;
  trackCount: number;
}

/**
 * As assinaturas que ainda podem receber aviso: playlist publicada e menos avisos do que liberações
 * (as faixas e o epílogo).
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
      locale: pushSubscriptions.locale,
      lastNotifiedPosition: pushSubscriptions.lastNotifiedPosition,
      failedCount: pushSubscriptions.failedCount,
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
        // O epílogo (T77) é mais uma liberação, na posição N+1: quem foi avisado da última faixa
        // ainda espera por ele.
        sql`${pushSubscriptions.lastNotifiedPosition} < ${trackCount} + (case when ${playlists.epilogue} is not null and ${trackCount} > 0 then 1 else 0 end)`,
      ),
    );
}

/**
 * Reserva a assinatura para um envio: só pega se ainda há aviso devido (`released` passa do que foi
 * anotado) e ninguém a reservou, ou a reserva venceu. Dois envios ao mesmo tempo (o temporizador e o
 * intervalo, ou a fila entregando a mesma mensagem duas vezes) não avisam a mesma pessoa duas vezes.
 * Devolve se pegou.
 */
export async function claim(
  db: Executor,
  id: string,
  released: number,
  now: Date,
  leaseMs: number,
): Promise<boolean> {
  const rows = await db
    .update(pushSubscriptions)
    .set({ claimedUntil: new Date(now.getTime() + leaseMs) })
    .where(
      and(
        eq(pushSubscriptions.id, id),
        lt(pushSubscriptions.lastNotifiedPosition, released),
        or(isNull(pushSubscriptions.claimedUntil), lte(pushSubscriptions.claimedUntil, now)),
      ),
    )
    .returning({ id: pushSubscriptions.id });
  return rows.length > 0;
}

/** Solta a reserva sem anotar nada (o envio não chegou a acontecer): a próxima execução tenta. */
export async function release(db: Executor, id: string): Promise<void> {
  await db
    .update(pushSubscriptions)
    .set({ claimedUntil: null })
    .where(eq(pushSubscriptions.id, id));
}

/**
 * O aviso saiu: guarda até onde foi (nunca para trás), zera a sequência de falhas e solta a reserva.
 */
export async function markNotified(db: Executor, id: string, position: number): Promise<void> {
  await db
    .update(pushSubscriptions)
    .set({
      lastNotifiedPosition: sql`greatest(${pushSubscriptions.lastNotifiedPosition}, ${position})`,
      failedCount: 0,
      failingSince: null,
      claimedUntil: null,
    })
    .where(eq(pushSubscriptions.id, id));
}

export interface FailureStreak {
  failedCount: number;
  /** O instante da primeira falha da sequência. */
  failingSince: Date;
}

/**
 * Soma uma falha e devolve a sequência (`null` se a assinatura já não existe). A primeira falha da
 * sequência marca `failingSince`; as seguintes o preservam, para medir há quanto tempo nada chega.
 * Também solta a reserva do envio (T97).
 */
export async function bumpFailed(
  db: Executor,
  id: string,
  now: Date,
): Promise<FailureStreak | null> {
  const [row] = await db
    .update(pushSubscriptions)
    .set({
      failedCount: sql`${pushSubscriptions.failedCount} + 1`,
      failingSince: sql`coalesce(${pushSubscriptions.failingSince}, ${now.toISOString()}::timestamptz)`,
      claimedUntil: null,
    })
    .where(eq(pushSubscriptions.id, id))
    .returning({
      failedCount: pushSubscriptions.failedCount,
      failingSince: pushSubscriptions.failingSince,
    });
  return row?.failingSince
    ? { failedCount: row.failedCount, failingSince: row.failingSince }
    : null;
}

/** Quantas assinaturas há e quantas falharam no último envio (contam até dar certo ou serem removidas). */
export async function countHealth(db: Executor): Promise<{ total: number; failing: number }> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      failing: sql<number>`(count(*) filter (where ${pushSubscriptions.failedCount} > 0))::int`,
    })
    .from(pushSubscriptions);
  return { total: row?.total ?? 0, failing: row?.failing ?? 0 };
}
