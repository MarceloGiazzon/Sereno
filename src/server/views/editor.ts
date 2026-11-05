// O que o criador recebe (05-api.md, "EditorView"). Aqui nada é escondido: quem tem o token de
// edição vê a playlist inteira, inclusive as faixas que ainda não foram liberadas. Por isso esta
// view só sai por rotas que exigem o token e NUNCA chega a uma página ou rota do ouvinte.
// Como a do ouvinte, cada objeto é montado campo a campo.

import {
  calendarEditable,
  maxReachedPosition,
  maxRevealStartedPosition,
  releaseAt,
  timeline,
} from "../../core/calendar";
import { MAX_EPILOGUE, MAX_INVITES, MAX_NOTE, MAX_TRACKS } from "../../core/limits";
import { spotifyUrl, youtubeUrl } from "../../core/links";
import type { Theme } from "../../core/themes";
import type { Invite, Playlist, Reply, Track, TrackNote, TrackText } from "../db/schema";
import { calendarConfigOf } from "./listener";

export interface EditorTrack {
  id: string;
  position: number;
  title: string;
  artist: string;
  coverUrl: string | null;
  youtube: { id: string; start: number; music: boolean; url: string } | null;
  spotify: { id: string; url: string } | null;
  linkStatus: "unknown" | "ok" | "broken";
  note: string; // "" se não houver
  lyrics: { lang: string; body: string } | null;
  translation: { lang: string; body: string } | null;
  chords: { body: string } | null;
  releaseAt: string; // ISO; no modo presente, como se o ouvinte começasse "agora"
  phase: "locked" | "revealing" | "released"; // para um ouvinte hipotético que começou no primeiro dia
  editable: boolean; // link, título e artista: trava quando a faixa é liberada
  /** O bilhete ainda pode mudar: falso desde que a revelação começou para alguém (D-021). */
  noteEditable: boolean;
  /**
   * A faixa ainda pode mudar de lugar ou sair: falso desde que a revelação começou para alguém. Mudar a
   * ordem ou apagar e pôr de novo daria ao ouvinte um segundo sorteio do mesmo bilhete (D-021, T100).
   */
  movable: boolean;
}

/** Uma resposta de quem ouve (T78). Sem nada de quem escreveu: o servidor também não sabe. */
export interface EditorReply {
  id: string;
  trackId: string;
  position: number;
  body: string;
  createdAt: string; // ISO
}

/** Como este editor foi aberto e o que a conta da sessão pode fazer com a playlist (M9, 12 · 9.3). */
export interface EditorAccess {
  /** `token`: pelo link de edição; `owner`: pelo id da playlist com a sessão do dono. */
  via: "token" | "owner";
  /** A playlist tem dono e é a conta desta sessão. */
  owned: boolean;
  /** Há sessão, a playlist não tem dono e o editor foi aberto pelo token: mostra “Guardar na minha conta”. */
  canAttach: boolean;
}

/**
 * Um convite como quem cria o vê (M9, 12 · 9.3). O `url` leva o **código**: só o criador o vê (D11), e é com ele que
 * copia o link de novo. `claimedBy` diz, se foi uma conta, o nome dela (R26-7); um aparelho sem conta fica `device`.
 */
export interface EditorInvite {
  id: string;
  label: string;
  url: string;
  status: "pending" | "claimed" | "revoked";
  claimedAt: string | null;
  claimedBy: { kind: "account"; displayName: string } | { kind: "device" } | null;
}

export interface EditorView {
  playlist: {
    id: string;
    slug: string;
    status: "draft" | "published" | "paused" | "removed";
    title: string;
    description: string | null;
    creatorName: string | null;
    timezone: string;
    releaseTime: string;
    startDate: string;
    calendarMode: "fixed" | "per_listener";
    dayLengthSeconds: number;
    publicUrl: string | null; // só publicada ou pausada (o endereço fica o mesmo)
    calendarEditable: boolean;
    listenerCount: number;
    /** O epílogo (T76): "" se não houver. */
    epilogue: string;
    /** Quando o epílogo chega (o instante da posição N+1); `null` sem faixas. */
    epilogueReleaseAt: string | null;
    /** Falso depois que o epílogo chegou para alguém: trava como uma faixa liberada. */
    epilogueEditable: boolean;
    /** A chave de quem cria: quem ouve pode responder ao bilhete (T78). */
    repliesEnabled: boolean;
    /** O operador bloqueou as respostas na instância (`REPLIES_DISABLED=1`): a chave não vale. */
    repliesBlocked: boolean;
    /** O tema da página de quem ouve (T79). */
    theme: Theme;
    /** Quem pode ouvir (M9, D8): `link` (padrão) ou `invite` (só quem foi convidado). */
    audience: "link" | "invite";
  };
  tracks: EditorTrack[];
  /** As respostas, a mais nova primeiro (no máximo `MAX_EDITOR_REPLIES`); `total` conta todas. */
  replies: { total: number; items: EditorReply[] };
  limits: { maxTracks: number; maxNote: number; maxEpilogue: number };
  allowShortDays: boolean;
  access: EditorAccess;
  /** Os convites da playlist (M9): do mais antigo ao mais novo, no máximo `max`. */
  invites: { max: number; items: EditorInvite[] };
}

export interface EditorInput {
  playlist: Playlist;
  tracks: Track[]; // qualquer ordem: a view ordena por position
  notes: Map<string, TrackNote>; // por trackId
  texts: Map<string, TrackText[]>; // por trackId
  /** O início de cada ouvinte (só existe no modo presente). */
  listenerStarts: Date[];
  now: Date;
  /** `PUBLIC_URL`, sem a barra final. */
  baseUrl: string;
  allowShortDays: boolean;
  /** As respostas que a view leva e quantas existem ao todo. Sem elas, nenhuma. */
  replies?: { items: Reply[]; total: number };
  /** `REPLIES_DISABLED=1`. */
  repliesBlocked?: boolean;
  /** Sem ele: aberto pelo link, sem conta (o que valia antes do M9). */
  access?: EditorAccess;
  /** Os convites, com o nome da conta que abriu cada um. Sem eles, nenhum. */
  invites?: Array<{ invite: Invite; claimerName: string | null }>;
}

/** Quantas respostas a `EditorView` leva: ela volta a cada salvamento, e não pode crescer sem fim. */
export const MAX_EDITOR_REPLIES = 200;

/**
 * As faixas até esta posição (inclusive) não podem mais ter título, artista ou link editados.
 * Rascunho: nenhuma. Publicada: as que algum ouvinte já recebeu. Removida pela moderação: todas.
 * Mover e remover travam antes, com o bilhete (`noteLockedUpTo`). A `EditorView` mostra `editable`
 * por esta regra e o serviço a usa para recusar.
 */
export function lockedUpTo(
  playlist: Playlist,
  trackCount: number,
  listenerStarts: Date[],
  now: Date,
): number {
  if (playlist.status === "removed") return trackCount;
  if (playlist.status === "draft") return 0;
  return maxReachedPosition(calendarConfigOf(playlist), trackCount, now, listenerStarts);
}

/**
 * Os bilhetes até esta posição (inclusive) não podem mais mudar, nem a faixa ser movida ou removida:
 * alguém já os viu embaralhados, e um sorteio novo do mesmo texto, comparado com o anterior, ajuda a
 * deduzir a ordem (D-021, A2). Apagar e acrescentar de novo, ou mover para depois, seriam o mesmo.
 * Rascunho: nenhum (só o criador vê a prévia). Removida: todos.
 */
export function noteLockedUpTo(
  playlist: Playlist,
  trackCount: number,
  listenerStarts: Date[],
  now: Date,
): number {
  if (playlist.status === "removed") return trackCount;
  if (playlist.status === "draft") return 0;
  return maxRevealStartedPosition(calendarConfigOf(playlist), trackCount, now, listenerStarts);
}

/**
 * O epílogo já chegou para alguém? No calendário fixo, se a posição N+1 já passou; no modo presente,
 * para o ouvinte mais adiantado. Daí em diante o epílogo não muda e a playlist não ganha faixa: uma
 * faixa nova empurraria o epílogo, que já foi lido, para o dia seguinte (R-21).
 */
export function epilogueReached(
  playlist: Playlist,
  trackCount: number,
  listenerStarts: Date[],
  now: Date,
): boolean {
  if (!playlist.epilogue || trackCount === 0 || playlist.status === "draft") return false;
  const config = calendarConfigOf(playlist);
  return maxReachedPosition(config, trackCount + 1, now, listenerStarts) > trackCount;
}

export function toEditorView(input: EditorInput): EditorView {
  const { playlist, notes, texts, listenerStarts, now } = input;
  const tracks = input.tracks.slice().sort((a, b) => a.position - b.position);
  const config = calendarConfigOf(playlist);
  const listenerCount = listenerStarts.length;
  const locked = lockedUpTo(playlist, tracks.length, listenerStarts, now);
  const noteLocked = noteLockedUpTo(playlist, tracks.length, listenerStarts, now);

  // No modo presente não há um início só: mostra como seria para quem começasse agora.
  const entries = timeline(
    config,
    tracks.length,
    now,
    playlist.calendarMode === "per_listener" ? now : undefined,
  );

  const out: EditorTrack[] = tracks.map((track, i) => {
    const entry = entries[i]!;
    const note = notes.get(track.id);
    const textOf = (kind: TrackText["kind"]) =>
      texts.get(track.id)?.find((candidate) => candidate.kind === kind) ?? null;
    const lyrics = textOf("lyrics");
    const translation = textOf("translation");
    const chords = textOf("chords");
    return {
      id: track.id,
      position: track.position,
      title: track.title,
      artist: track.artist,
      coverUrl: track.coverUrl,
      youtube: track.youtubeId
        ? {
            id: track.youtubeId,
            start: track.youtubeStart,
            music: track.youtubeMusic,
            url: youtubeUrl(track.youtubeId, track.youtubeStart, track.youtubeMusic),
          }
        : null,
      spotify: track.spotifyId ? { id: track.spotifyId, url: spotifyUrl(track.spotifyId) } : null,
      linkStatus: track.linkStatus,
      note: note ? note.body : "",
      lyrics: lyrics ? { lang: lyrics.lang, body: lyrics.body } : null,
      translation: translation ? { lang: translation.lang, body: translation.body } : null,
      chords: chords ? { body: chords.body } : null,
      releaseAt: entry.releaseAt.toISOString(),
      phase: entry.phase,
      editable: track.position > locked,
      noteEditable: track.position > noteLocked,
      movable: track.position > noteLocked,
    };
  });

  return {
    playlist: {
      id: playlist.id,
      slug: playlist.slug,
      status: playlist.status,
      title: playlist.title,
      description: playlist.description,
      creatorName: playlist.creatorName,
      timezone: playlist.timezone,
      releaseTime: playlist.releaseTime,
      startDate: playlist.startDate,
      calendarMode: playlist.calendarMode,
      dayLengthSeconds: playlist.dayLengthSeconds,
      publicUrl:
        playlist.status === "published" || playlist.status === "paused"
          ? `${input.baseUrl}/p/${playlist.slug}`
          : null,
      calendarEditable:
        playlist.status !== "removed" &&
        calendarEditable(playlist.status, config, tracks.length, now, listenerCount),
      listenerCount,
      epilogue: playlist.epilogue ?? "",
      epilogueReleaseAt:
        tracks.length === 0
          ? null
          : releaseAt(
              config,
              tracks.length + 1,
              playlist.calendarMode === "per_listener" ? now : undefined,
            ).toISOString(),
      epilogueEditable:
        playlist.status !== "removed" &&
        !epilogueReached(playlist, tracks.length, listenerStarts, now),
      repliesEnabled: playlist.repliesEnabled,
      repliesBlocked: input.repliesBlocked === true,
      theme: playlist.theme,
      audience: playlist.audience,
    },
    tracks: out,
    replies: repliesOf(input.replies, tracks),
    limits: { maxTracks: MAX_TRACKS, maxNote: MAX_NOTE, maxEpilogue: MAX_EPILOGUE },
    allowShortDays: input.allowShortDays,
    access: input.access ?? { via: "token", owned: false, canAttach: false },
    invites: {
      max: MAX_INVITES,
      items: (input.invites ?? []).map(({ invite, claimerName }) =>
        toEditorInvite(invite, claimerName, input.baseUrl),
      ),
    },
  };
}

/** Um convite, campo a campo: nunca o hash do token do aparelho, nem o id da conta, nem o do ouvinte. */
function toEditorInvite(invite: Invite, claimerName: string | null, baseUrl: string): EditorInvite {
  const claimedBy: EditorInvite["claimedBy"] =
    invite.claimedUserId !== null
      ? { kind: "account", displayName: claimerName ?? "" }
      : invite.claimTokenHash !== null
        ? { kind: "device" }
        : null;
  return {
    id: invite.id,
    label: invite.label,
    url: `${baseUrl}/c/${invite.code}`,
    status: invite.status,
    claimedAt: invite.claimedAt ? invite.claimedAt.toISOString() : null,
    // Um convite que não está resgatado não tem quem o abriu (o revogado depois de aberto guarda o aviso).
    claimedBy: invite.status === "pending" ? null : claimedBy,
  };
}

function repliesOf(replies: EditorInput["replies"], tracks: Track[]): EditorView["replies"] {
  if (!replies) return { total: 0, items: [] };
  const positions = new Map(tracks.map((track) => [track.id, track.position]));
  const items: EditorReply[] = [];
  for (const reply of replies.items.slice(0, MAX_EDITOR_REPLIES)) {
    const position = positions.get(reply.trackId);
    if (position === undefined) continue; // de outra playlist: não deveria chegar aqui
    items.push({
      id: reply.id,
      trackId: reply.trackId,
      position,
      body: reply.body,
      createdAt: reply.createdAt.toISOString(),
    });
  }
  return { total: replies.total, items };
}
