// O que a página de moderação recebe. Quem a vê já provou ter o `ADMIN_TOKEN`; mesmo assim, como nas
// outras views, cada objeto é montado campo a campo: o formato é o contrato com a tela e nada de uma
// faixa (título, artista, bilhete) entra aqui, só a playlist e o que foi dito na denúncia.

import type { ReportReason } from "../../core/limits";
import type { Playlist } from "../db/schema";
import type { NoticeHealth } from "../jobs/health";

export interface AdminReport {
  id: string;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
}

export interface AdminPlaylist {
  id: string;
  slug: string;
  title: string;
  status: Playlist["status"];
  reports: AdminReport[];
}

export interface AdminRemoved {
  id: string;
  slug: string;
  title: string;
  removedAt: string | null;
}

export interface AdminView {
  /** Denúncias abertas no total, mesmo as que a página não carregou. */
  openCount: number;
  truncated: boolean;
  /** Playlists com denúncia aberta, na ordem da denúncia mais antiga. */
  playlists: AdminPlaylist[];
  /**
   * As removidas que não aparecem em `playlists` (não têm denúncia aberta, ou ela ficou além do
   * que a página carrega): restaurar não depende de haver denúncia aberta.
   */
  removed: AdminRemoved[];
}

export interface AdminInput {
  /** As denúncias abertas carregadas, da mais antiga para a mais nova. */
  open: {
    id: string;
    reason: ReportReason;
    details: string | null;
    createdAt: Date;
    playlist: Playlist;
  }[];
  openCount: number;
  removed: Playlist[];
}

export function toAdminView({ open, openCount, removed }: AdminInput): AdminView {
  const byPlaylist = new Map<string, AdminPlaylist>();
  for (const row of open) {
    const { playlist } = row;
    const group = byPlaylist.get(playlist.id) ?? {
      id: playlist.id,
      slug: playlist.slug,
      title: playlist.title,
      status: playlist.status,
      reports: [],
    };
    group.reports.push({
      id: row.id,
      reason: row.reason,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
    });
    byPlaylist.set(playlist.id, group);
  }

  return {
    openCount,
    truncated: openCount > open.length,
    playlists: [...byPlaylist.values()],
    removed: removed
      .filter((playlist) => !byPlaylist.has(playlist.id))
      .map((playlist) => ({
        id: playlist.id,
        slug: playlist.slug,
        title: playlist.title,
        removedAt: playlist.removedAt?.toISOString() ?? null,
      })),
  };
}

// --- A saúde dos avisos (T65) ---

/** Quem roda o aviso: o despertar no instante exato, o cron diário da Vercel ou o intervalo de 5 minutos do Docker. */
export const NOTICE_SOURCES = ["wake", "cron", "interval"] as const;
export type NoticeSource = (typeof NOTICE_SOURCES)[number];

/** Sem nenhuma execução há tanto tempo, algo parou: o cron da Vercel roda uma vez por dia, com até 1 h de folga. */
export const NOTICE_LATE_MS = 26 * 60 * 60 * 1000;
/** Um despertar planejado que passou disso sem ser substituído por outro não aconteceu. */
export const NOTICE_WAKE_GRACE_MS = 15 * 60 * 1000;

/**
 * `idle`: ninguém assinou, não há o que vigiar. `late`: nenhum aviso rodou há mais de 26 h, ou um
 * despertar planejado não aconteceu. `failing`: a última execução teve falha, ou há assinatura com falha
 * pendente. `ok`: o resto.
 */
export type NoticeStatus = "idle" | "ok" | "late" | "failing";

export interface AdminNoticeRun {
  source: NoticeSource;
  at: string;
  due: number;
  sent: number;
  failed: number;
  gone: number;
}

export interface AdminNotices {
  status: NoticeStatus;
  subscriptions: number;
  /** Assinaturas cujo último envio falhou (são tentadas de novo; com 5 falhas seguidas, removidas). */
  failing: number;
  /** A última execução de cada origem que já rodou, na ordem de `NOTICE_SOURCES`. */
  runs: AdminNoticeRun[];
  /** O despertar planejado por último; `at` nulo se não havia nada a esperar. */
  nextWake: { at: string | null; plannedAt: string } | null;
}

export function toAdminNotices(health: NoticeHealth, now: Date): AdminNotices {
  const runs = NOTICE_SOURCES.flatMap((source) => {
    const run = health.runs[source];
    return run
      ? [
          {
            source,
            at: run.at,
            due: run.due,
            sent: run.sent,
            failed: run.failed,
            gone: run.gone,
          },
        ]
      : [];
  });
  const latest = runs.reduce<AdminNoticeRun | null>(
    (best, run) => (!best || Date.parse(run.at) > Date.parse(best.at) ? run : best),
    null,
  );
  const { total, failing } = health.subscriptions;
  const wakeAt = health.nextWake?.at ? Date.parse(health.nextWake.at) : null;

  let status: NoticeStatus = "ok";
  if (total === 0) status = "idle";
  else if (
    !latest ||
    now.getTime() - Date.parse(latest.at) > NOTICE_LATE_MS ||
    (wakeAt !== null && now.getTime() - wakeAt > NOTICE_WAKE_GRACE_MS)
  )
    status = "late";
  else if (failing > 0 || latest.failed > 0) status = "failing";

  return {
    status,
    subscriptions: total,
    failing,
    runs,
    nextWake: health.nextWake
      ? { at: health.nextWake.at, plannedAt: health.nextWake.plannedAt }
      : null,
  };
}
