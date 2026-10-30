// O que a página de moderação recebe. Quem a vê já provou ter o `ADMIN_TOKEN`; mesmo assim, como nas
// outras views, cada objeto é montado campo a campo: o formato é o contrato com a tela e nada de uma
// faixa (título, artista, bilhete) entra aqui, só a playlist e o que foi dito na denúncia.

import type { ReportReason } from "../../core/limits";
import type { Playlist } from "../db/schema";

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
