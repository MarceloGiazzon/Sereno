import { db } from "../db/client";
import type { Playlist } from "../db/schema";
import type { AdminAction, ReportInput } from "../http/schemas";
import { readNoticeHealth } from "../jobs/health";
import * as playlistsRepo from "../repos/playlists";
import * as reportsRepo from "../repos/reports";
import { toAdminNotices, toAdminView, type AdminNotices, type AdminView } from "../views/admin";
import { ANONYMOUS, type ListenerWho } from "./access";
import { loadPlaylist, type Forbidden } from "./listener";

// Denúncias e moderação. O serviço não conhece HTTP: devolve resultados tipados e a rota traduz
// (not-found → 404, gone → 410). Uma denúncia não muda nada sozinha: só quem tem o `ADMIN_TOKEN`
// remove uma playlist, e só a moderação a devolve (03-modelo-de-dados.md, regra 6).

export type CreateReportResult =
  { kind: "not-found" } | { kind: "gone" } | Forbidden | { kind: "created" };

/**
 * Registra a denúncia de uma playlist publicada. Rascunho e slug inexistente são 404 (não confirma
 * que o rascunho existe); a já removida é 410, como o resto da API do ouvinte.
 */
export async function createReport(
  slug: string,
  input: Pick<ReportInput, "reason" | "details">,
  who: ListenerWho = ANONYMOUS,
): Promise<CreateReportResult> {
  const loaded = await loadPlaylist(slug, who);
  if (!("playlist" in loaded)) return loaded;
  const details = input.details?.trim();
  await reportsRepo.insert(db, {
    playlistId: loaded.playlist.id,
    reason: input.reason,
    details: details ? details : null,
  });
  return { kind: "created" };
}

// --- A página de moderação ---

/** Quantas denúncias abertas a página carrega: o resto espera as primeiras serem resolvidas. */
export const ADMIN_REPORT_LIMIT = 200;

export async function getAdminView(): Promise<AdminView> {
  const [open, openCount, removed] = await Promise.all([
    reportsRepo.listOpen(db, ADMIN_REPORT_LIMIT),
    reportsRepo.countOpen(db),
    playlistsRepo.listRemoved(db),
  ]);
  return toAdminView({ open, openCount, removed });
}

/** Se os avisos de faixa nova estão saindo (T65): o que cada origem fez por último e o próximo despertar. */
export async function getAdminNotices(now: Date): Promise<AdminNotices> {
  return toAdminNotices(await readNoticeHealth(), now);
}

// --- As ações ---

export type ModerationResult =
  | { kind: "not-found" }
  /** Remover ou restaurar uma playlist que ainda é rascunho (nunca foi pública). */
  | { kind: "wrong-state" }
  | { kind: "ok"; status: Playlist["status"] };

/**
 * `remove` e `restore` valem uma vez só: repetir não muda nada e responde ok (um toque duplo no
 * botão não vira erro). Só uma publicada é removida e só uma removida volta a ser publicada, então
 * um rascunho nunca fica público por aqui. A linha fica travada, como nas mutações do editor: a
 * remoção espera uma edição em andamento, e a edição seguinte já encontra a playlist removida.
 */
export async function moderate(
  playlistId: string,
  action: AdminAction,
  now: Date,
): Promise<ModerationResult> {
  return db.transaction(async (tx): Promise<ModerationResult> => {
    const playlist = await playlistsRepo.lockById(tx, playlistId);
    if (!playlist) return { kind: "not-found" };

    switch (action.action) {
      case "remove":
        if (playlist.status === "removed") return { kind: "ok", status: "removed" };
        if (playlist.status !== "published") return { kind: "wrong-state" };
        await playlistsRepo.update(tx, playlist.id, { status: "removed", removedAt: now });
        return { kind: "ok", status: "removed" };

      case "restore":
        if (playlist.status === "published") return { kind: "ok", status: "published" };
        if (playlist.status !== "removed") return { kind: "wrong-state" };
        await playlistsRepo.update(tx, playlist.id, { status: "published", removedAt: null });
        return { kind: "ok", status: "published" };

      case "resolve-report": {
        const found = await reportsRepo.resolve(tx, playlist.id, action.reportId, now);
        return found ? { kind: "ok", status: playlist.status } : { kind: "not-found" };
      }
    }
  });
}
