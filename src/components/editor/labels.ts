import type { EditorTrack, EditorView } from "@/server/views/editor";
import type { ListenerFormat } from "../listener/format";
import type { T } from "./messages";

/** "YouTube", "YouTube Music", "Spotify" ou "YouTube + Spotify", conforme os links da faixa. */
export function platformLabel(track: EditorTrack, t: T): string {
  if (track.youtube && track.spotify) return t("editor.platform.both");
  if (track.spotify) return t("editor.platform.spotify");
  return track.youtube?.music ? t("editor.platform.ytMusic") : t("editor.platform.youtube");
}

/**
 * "ter., 1 de dez. · 8:00". No modo presente não há um dia só (cada pessoa tem o seu), então fica vazio.
 * Sem `format` (antes da hidratação) também: a data só aparece no navegador.
 */
export function releaseLabel(
  track: EditorTrack,
  playlist: EditorView["playlist"],
  format: ListenerFormat | null,
): string {
  if (!format || playlist.calendarMode !== "fixed") return "";
  return `${format.weekdayDate(track.releaseAt)} · ${format.time(track.releaseAt)}`;
}

/** "3 faixas · até 3 de dez." (a data só no modo "todos juntos" e depois da hidratação). */
export function tracksSummary(view: EditorView, format: ListenerFormat | null, t: T): string {
  const n = view.tracks.length;
  const count = n === 1 ? t("editor.trackCountOne") : t("editor.trackCountMany", { n });
  const last = view.tracks.at(-1);
  if (!last || !format || view.playlist.calendarMode !== "fixed") return count;
  return `${count} · ${t("editor.until", { date: format.date(last.releaseAt) })}`;
}

/** O resumo de "Sobre a playlist" fechada: o modo do calendário e quando a primeira música chega. */
export function aboutSummary(view: EditorView, format: ListenerFormat | null, t: T): string {
  const mode =
    view.playlist.calendarMode === "per_listener"
      ? t("editor.mode.perListener")
      : t("editor.mode.fixed");
  const first = firstReleaseText(view, format, t).replace(/\.$/, "");
  return first ? `${mode} · ${first}` : mode;
}

/**
 * "Publicada · 6 faixas", "Rascunho · 3 faixas" ou "Removida" (sem contagem quando não há faixa),
 * a linha de estado do cabeçalho do editor fora do rascunho novo.
 */
export function editorStatusLine(view: EditorView, t: T): string {
  const n = view.tracks.length;
  const status = t(
    view.playlist.status === "published"
      ? "editor.statusPublished"
      : view.playlist.status === "paused"
        ? "editor.statusPaused"
        : view.playlist.status === "removed"
          ? "editor.statusRemoved"
          : "editor.statusDraft",
  );
  const parts = [status];
  if (n > 0) parts.push(n === 1 ? t("editor.trackCountOne") : t("editor.trackCountMany", { n }));
  // Só para convidados (M9): quem cria vê logo, sem abrir a seção.
  if (view.playlist.audience === "invite") parts.push(t("editor.statusInviteOnly"));
  return parts.join(" · ");
}

/** O que a pessoa lê na confirmação de publicar: quando a primeira música chega. */
export function firstReleaseText(view: EditorView, format: ListenerFormat | null, t: T): string {
  if (view.playlist.calendarMode === "per_listener") return t("editor.publishFirstPerListener");
  const first = view.tracks[0];
  if (!first || !format) return "";
  return t("editor.publishFirst", {
    date: `${format.weekdayDate(first.releaseAt)}, ${format.time(first.releaseAt)}`,
  });
}
