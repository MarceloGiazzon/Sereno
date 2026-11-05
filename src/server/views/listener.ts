// A ÚNICA porta de saída dos dados do ouvinte (07-seguranca-anti-spoiler.md).
// Cada objeto é montado campo a campo, de propósito: copiar o objeto do banco inteiro é a
// forma mais comum de vazar um campo novo sem perceber. Por isso este arquivo não tem
// nenhum operador de espalhamento, e o critério de aceite da T24 é um grep por ele.

import { releaseAt as releaseAtOf, timeline, type CalendarConfig } from "../../core/calendar";
import { canScramble, revealPayload, type RevealPayload } from "../../core/reveal";
import type { Theme } from "../../core/themes";
import type { Playlist, Track, TrackNote, TrackText } from "../db/schema";

export type ListenerLinks = {
  youtube?: { id: string; start: number; music: boolean };
  spotify?: { id: string };
};

export type ListenerTrack =
  /** `revealStartAt`: quando o bilhete começa a aparecer (é só horário; a rota do bilhete já o diz). */
  | { position: number; phase: "locked"; releaseAt: string; revealStartAt: string }
  | { position: number; phase: "revealing"; releaseAt: string; reveal: RevealPayload | null }
  | {
      position: number;
      phase: "released";
      releaseAt: string;
      title: string;
      artist: string;
      coverUrl: string | null;
      links: ListenerLinks;
      note: string | null; // texto original
      lyrics: { lang: string; body: string } | null;
      translation: { lang: string; body: string } | null;
      chords: { body: string } | null;
    };

export interface PublicPlaylist {
  slug: string;
  title: string;
  description: string | null;
  creatorName: string | null;
  trackCount: number;
  releasedCount: number;
  calendarMode: "fixed" | "per_listener";
  timezone: string;
  releaseTime: string;
  finished: boolean; // todas liberadas
  /** O tema da página (T79). Não revela nada da música: vale também com a playlist fechada. */
  theme: Theme;
}

/**
 * O epílogo (T76): um bilhete sem música no instante da posição N+1. Antes da hora só se sabe que
 * existe e quando chega; o texto vem só depois. Playlist sem epílogo não tem a chave.
 */
export type ListenerEpilogue = { releaseAt: string } | { releaseAt: string; body: string };

/**
 * A playlist pausada por quem criou (M9, D7): do que ela é, o ouvinte só sabe o título. Nenhuma faixa, texto,
 * descrição ou criador; é por aqui que a página, e só ela, fala de uma pausada.
 */
export type PausedView = { kind: "paused"; title: string };

export function toPausedView(playlist: Pick<Playlist, "title">): PausedView {
  return { kind: "paused", title: playlist.title };
}

export type ListenerView =
  | { kind: "needs-start"; playlist: PublicPlaylist; serverNow: string }
  | {
      kind: "ready";
      playlist: PublicPlaylist;
      tracks: ListenerTrack[];
      epilogue?: ListenerEpilogue;
      serverNow: string;
      /**
       * Quem ouve pode responder ao bilhete das faixas liberadas (T78). É só a chave: as respostas
       * nunca entram nesta view, e o servidor confere a hora de novo ao receber cada uma.
       */
      repliesOpen: boolean;
    };

export interface ListenerInput {
  playlist: Playlist;
  tracks: Track[]; // qualquer ordem: a view ordena por position
  notes: Map<string, TrackNote>; // por trackId
  texts: Map<string, TrackText[]>; // por trackId
  listenerStartedAt: Date | null;
  now: Date;
  /** `REPLIES_DISABLED=1`: as respostas ficam fechadas mesmo com a chave da playlist ligada. */
  repliesBlocked?: boolean;
}

export function calendarConfigOf(playlist: Playlist): CalendarConfig {
  return {
    startDate: playlist.startDate,
    releaseTime: playlist.releaseTime,
    timezone: playlist.timezone,
    mode: playlist.calendarMode,
    dayLengthSeconds: playlist.dayLengthSeconds,
  };
}

/** O que qualquer visitante pode saber da playlist: nunca nada de faixa. Serve também ao OG e às meta tags. */
export function toPublicPlaylist(
  playlist: Playlist,
  trackCount: number,
  releasedCount: number,
): PublicPlaylist {
  return {
    slug: playlist.slug,
    title: playlist.title,
    description: playlist.description,
    creatorName: playlist.creatorName,
    trackCount,
    releasedCount,
    calendarMode: playlist.calendarMode,
    timezone: playlist.timezone,
    releaseTime: playlist.releaseTime,
    finished: trackCount > 0 && releasedCount === trackCount,
    theme: playlist.theme,
  };
}

function linksOf(track: Track): ListenerLinks {
  const links: ListenerLinks = {};
  if (track.youtubeId) {
    links.youtube = { id: track.youtubeId, start: track.youtubeStart, music: track.youtubeMusic };
  }
  if (track.spotifyId) links.spotify = { id: track.spotifyId };
  return links;
}

/**
 * O bilhete inteiro, na ordem certa, para o cartão "Próxima" assentar as últimas peças no instante da
 * liberação (R-13), com os mesmos ids opacos da revelação. `null` antes da hora (o servidor decide) e
 * para bilhete que não se embaralha. Depois da hora não há segredo: a faixa liberada já traz o texto.
 */
export function releasedReveal(
  note: TrackNote | undefined,
  revealStart: Date,
  releaseAt: Date,
  now: Date,
): RevealPayload | null {
  if (!note || !canScramble(note) || now.getTime() < releaseAt.getTime()) return null;
  return revealPayload(note, now, revealStart, releaseAt);
}

export function toListenerView(input: ListenerInput): ListenerView {
  const { playlist, notes, texts, listenerStartedAt, now } = input;
  const tracks = input.tracks.slice().sort((a, b) => a.position - b.position);
  const serverNow = now.toISOString();

  // Modo presente sem início: nenhuma faixa, nem o calendário.
  if (playlist.calendarMode === "per_listener" && !listenerStartedAt) {
    return {
      kind: "needs-start",
      playlist: toPublicPlaylist(playlist, tracks.length, 0),
      serverNow,
    };
  }

  const entries = timeline(
    calendarConfigOf(playlist),
    tracks.length,
    now,
    listenerStartedAt ?? undefined,
  );

  const out: ListenerTrack[] = tracks.map((track, i) => {
    const entry = entries[i]!;
    const releaseAt = entry.releaseAt.toISOString();

    if (entry.phase === "locked") {
      return {
        position: entry.position,
        phase: "locked",
        releaseAt,
        revealStartAt: entry.revealStartAt.toISOString(),
      };
    }

    const note = notes.get(track.id);

    if (entry.phase === "revealing") {
      // Bilhete que não se embaralha (curto demais, ou só peças iguais) não sai agora: só aparece na liberação.
      const scrambled = note && canScramble(note);
      return {
        position: entry.position,
        phase: "revealing",
        releaseAt,
        reveal: scrambled ? revealPayload(note, now, entry.revealStartAt, entry.releaseAt) : null,
      };
    }

    const textOf = (kind: TrackText["kind"]) =>
      texts.get(track.id)?.find((text) => text.kind === kind) ?? null;
    const lyrics = textOf("lyrics");
    const translation = textOf("translation");
    const chords = textOf("chords");
    return {
      position: entry.position,
      phase: "released",
      releaseAt,
      title: track.title,
      artist: track.artist,
      coverUrl: track.coverUrl,
      links: linksOf(track),
      note: note ? note.body : null,
      lyrics: lyrics ? { lang: lyrics.lang, body: lyrics.body } : null,
      translation: translation ? { lang: translation.lang, body: translation.body } : null,
      chords: chords ? { body: chords.body } : null,
    };
  });

  const releasedCount = out.filter((track) => track.phase === "released").length;
  const view: Extract<ListenerView, { kind: "ready" }> = {
    kind: "ready",
    playlist: toPublicPlaylist(playlist, tracks.length, releasedCount),
    tracks: out,
    serverNow,
    repliesOpen: playlist.repliesEnabled && input.repliesBlocked !== true,
  };
  const epilogue = epilogueOf(playlist, tracks.length, listenerStartedAt, now);
  if (epilogue) view.epilogue = epilogue;
  return view;
}

/**
 * Quantas liberações a playlist tem no calendário: as faixas e, se houver, o epílogo na posição N+1
 * (T77). É o que os avisos e o `.ics` contam: o epílogo chega como mais uma liberação.
 */
export function releaseSlots(playlist: Pick<Playlist, "epilogue">, trackCount: number): number {
  return trackCount + (playlist.epilogue && trackCount > 0 ? 1 : 0);
}

/**
 * O epílogo no instante da posição N+1 do mesmo calendário (no modo presente, pelo início do
 * ouvinte). `null` sem epílogo ou sem faixa: não há "depois do último dia" numa playlist vazia.
 */
export function epilogueOf(
  playlist: Playlist,
  trackCount: number,
  listenerStartedAt: Date | null,
  now: Date,
): ListenerEpilogue | null {
  if (!playlist.epilogue || trackCount === 0) return null;
  const at = releaseAtOf(
    calendarConfigOf(playlist),
    trackCount + 1,
    listenerStartedAt ?? undefined,
  );
  const releaseAt = at.toISOString();
  if (now.getTime() < at.getTime()) return { releaseAt };
  return { releaseAt, body: playlist.epilogue };
}
