import { revealStartAt } from "../../core/calendar";
import type { RevealPayload } from "../../core/reveal";
import { db } from "../db/client";
import type { Playlist, TrackText } from "../db/schema";
import { env } from "../env";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { hashToken, newToken } from "../security/tokens";
import {
  calendarConfigOf,
  releasedReveal,
  toListenerView,
  type ListenerView,
} from "../views/listener";

// Este serviço não conhece HTTP: devolve resultados tipados e a rota traduz (not-found → 404,
// gone → 410). Tudo o que sai para o ouvinte passa por `toListenerView`.

export type ListenerPageResult = ListenerView | { kind: "not-found" } | { kind: "gone" };

/** Estado do bilhete de uma faixa, como o endpoint de 05-api.md devolve. */
export type NoteState =
  | { phase: "locked"; revealStartAt: string }
  | { phase: "revealing"; reveal: RevealPayload | null }
  /** `reveal`: o bilhete inteiro, para o cartão assentar as últimas peças (R-13). Nunca traz a música. */
  | { phase: "released"; reveal?: RevealPayload };

export type NoteStateResult =
  { kind: "not-found" } | { kind: "gone" } | { kind: "ok"; state: NoteState };

export type StartResult =
  | { kind: "not-found" }
  | { kind: "gone" }
  | { kind: "not-per-listener" }
  | { kind: "already-started" }
  | { kind: "started"; token: string };

/** O formato de `newToken()`. O resto é lixo no cookie e nem chega ao banco. */
const TOKEN_SHAPE = /^[0-9a-zA-Z]{24}$/;

type Loaded = { playlist: Playlist } | { kind: "not-found" } | { kind: "gone" };

/** Rascunho não existe para o ouvinte (404) e playlist removida pela moderação dá 410. */
export async function loadPlaylist(slug: string): Promise<Loaded> {
  const playlist = await playlistsRepo.findBySlug(db, slug);
  if (!playlist || playlist.status === "draft") return { kind: "not-found" };
  if (playlist.status === "removed") return { kind: "gone" };
  return { playlist };
}

/** O ouvinte do cookie, só no modo presente e só se for desta playlist. */
export async function findListener(playlist: Playlist, token?: string | null) {
  if (playlist.calendarMode !== "per_listener" || !token || !TOKEN_SHAPE.test(token)) {
    return undefined;
  }
  return listenersRepo.findByTokenHash(db, playlist.id, hashToken(token));
}

async function loadView(slug: string, now: Date, listenerToken?: string | null) {
  const loaded = await loadPlaylist(slug);
  if (!("playlist" in loaded)) return loaded;
  const { playlist } = loaded;

  const listener = await findListener(playlist, listenerToken);
  const listenerStartedAt = listener ? listener.startedAt : null;
  const tracks = await tracksRepo.listByPlaylist(db, playlist.id);

  // Sem início, a view só devolve a tela "Começar": não há por que ler bilhetes e textos.
  const needsStart = playlist.calendarMode === "per_listener" && !listenerStartedAt;
  const trackIds = needsStart ? [] : tracks.map((track) => track.id);
  const [notes, textRows] = await Promise.all([
    notesRepo.getMany(db, trackIds),
    textsRepo.getMany(db, trackIds),
  ]);
  const texts = new Map<string, TrackText[]>();
  for (const row of textRows) {
    texts.set(row.trackId, [...(texts.get(row.trackId) ?? []), row]);
  }

  const view = toListenerView({
    playlist,
    tracks,
    notes,
    texts,
    listenerStartedAt,
    now,
    repliesBlocked: env().REPLIES_DISABLED,
  });
  return { view, playlist, listenerStartedAt, tracks, notes };
}

export async function getListenerPage(
  slug: string,
  now: Date,
  listenerToken?: string | null,
): Promise<ListenerPageResult> {
  const loaded = await loadView(slug, now, listenerToken);
  return "view" in loaded ? loaded.view : loaded;
}

export async function getNoteState(
  slug: string,
  position: number,
  now: Date,
  listenerToken?: string | null,
): Promise<NoteStateResult> {
  const loaded = await loadView(slug, now, listenerToken);
  if (!("view" in loaded)) return loaded;
  const { view, playlist, listenerStartedAt, tracks, notes } = loaded;

  // Modo presente sem início: não há faixa nenhuma para consultar.
  if (view.kind !== "ready") return { kind: "not-found" };
  const track = view.tracks.find((candidate) => candidate.position === position);
  if (!track) return { kind: "not-found" };

  const opensAt = revealStartAt(
    calendarConfigOf(playlist),
    position,
    listenerStartedAt ?? undefined,
  );
  if (track.phase === "locked") {
    return { kind: "ok", state: { phase: "locked", revealStartAt: opensAt.toISOString() } };
  }
  if (track.phase === "revealing") {
    return { kind: "ok", state: { phase: "revealing", reveal: track.reveal } };
  }
  // Liberada: a página recarrega e recebe a faixa pela view. Este endpoint não devolve a música, só o
  // bilhete na ordem certa (o mesmo texto que a faixa liberada já traz), para o cartão assentar.
  const row = tracks.slice().sort((a, b) => a.position - b.position)[position - 1];
  const reveal = releasedReveal(
    row ? notes.get(row.id) : undefined,
    opensAt,
    new Date(track.releaseAt),
    now,
  );
  return { kind: "ok", state: reveal ? { phase: "released", reveal } : { phase: "released" } };
}

/**
 * Modo presente: cria o ouvinte e devolve o token para a rota gravar no cookie.
 * Quem já tem um cookie válido não ganha outro ouvinte.
 */
export async function startListener(
  slug: string,
  now: Date,
  existingToken?: string | null,
): Promise<StartResult> {
  const loaded = await loadPlaylist(slug);
  if (!("playlist" in loaded)) return loaded;
  const { playlist } = loaded;

  if (playlist.calendarMode !== "per_listener") return { kind: "not-per-listener" };
  if (await findListener(playlist, existingToken)) return { kind: "already-started" };

  const token = newToken();
  await listenersRepo.insert(db, {
    playlistId: playlist.id,
    tokenHash: hashToken(token),
    startedAt: now,
  });
  return { kind: "started", token };
}
