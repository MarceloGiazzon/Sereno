import { firstReleaseAt, previewAt } from "../../core/calendar";
import { db } from "../db/client";
import type { EditorKey } from "../http/editor-key";
import { HttpError } from "../http/errors";
import * as notesRepo from "../repos/notes";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { calendarConfigOf, toListenerView, type ListenerView } from "../views/listener";
import { findPlaylist } from "./editor";
import type { TrackText } from "../db/schema";

/**
 * O slug que a prévia mostra no lugar do verdadeiro. Os componentes do ouvinte usam o slug para falar
 * com `/api/p/<slug>/…` e para guardar o "ouvida" no `localStorage`: com um slug que nenhuma playlist
 * tem (todo slug real termina em `-` e 8 caracteres), a prévia não chama a API pública (um rascunho
 * nem existe lá) e não mexe no que o próprio criador marcou como ouvido na playlist de verdade.
 */
export const PREVIEW_SLUG = "previa";

export type PreviewResult =
  | { kind: "not-found" }
  | { kind: "empty" }
  | { kind: "ok"; view: ListenerView; day: number; days: number };

/** `?dia=` sempre vira um dia que existe: texto, zero, negativo ou além da última faixa são ajustados. */
export function clampDay(requested: unknown, days: number): number {
  const n = typeof requested === "string" && /^\d{1,6}$/.test(requested) ? Number(requested) : 1;
  return Math.min(Math.max(n, 1), Math.max(days, 1));
}

/**
 * A página do ouvinte como estaria no dia `day` (ver `previewAt`), a partir do token de edição.
 * Funciona em rascunho (a única forma de ver uma playlist ainda não publicada) e depois de publicar;
 * a removida pela moderação não tem o que prever. É a mesma `toListenerView` do ouvinte: o criador
 * vê exatamente o que o ouvinte veria, sem hora própria nem campo a mais.
 */
export async function getPreview(key: EditorKey, requestedDay: unknown): Promise<PreviewResult> {
  const playlist = await findPlaylist(db, key).catch((error: unknown) => {
    if (error instanceof HttpError && error.status === 404) return undefined;
    throw error;
  });
  if (!playlist || playlist.status === "removed") return { kind: "not-found" };

  const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
  if (tracks.length === 0) return { kind: "empty" };
  const day = clampDay(requested(requestedDay), tracks.length);

  // No modo presente não há início de ouvinte: a prévia usa o da data de início da playlist.
  const config = calendarConfigOf(playlist);
  const present = playlist.calendarMode === "per_listener";
  const listenerStartedAt = present ? firstReleaseAt({ ...config, mode: "fixed" }) : null;
  const now = previewAt(config, day, listenerStartedAt ?? undefined);

  const ids = tracks.map((track) => track.id);
  const [notes, textRows] = await Promise.all([
    notesRepo.getMany(db, ids),
    textsRepo.getMany(db, ids),
  ]);
  const texts = new Map<string, TrackText[]>();
  for (const row of textRows) texts.set(row.trackId, [...(texts.get(row.trackId) ?? []), row]);

  const view = toListenerView({
    playlist: { ...playlist, slug: PREVIEW_SLUG },
    tracks,
    notes,
    texts,
    listenerStartedAt,
    now,
  });
  return { kind: "ok", view, day, days: tracks.length };
}

const requested = (value: unknown) => (Array.isArray(value) ? value[0] : value);
