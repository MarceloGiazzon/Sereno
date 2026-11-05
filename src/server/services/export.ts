import { spotifyUrl, youtubeUrl } from "../../core/links";
import { db } from "../db/client";
import type { Playlist, Track, TrackText } from "../db/schema";
import type { EditorKey } from "../http/editor-key";
import * as notesRepo from "../repos/notes";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { findPlaylist } from "./editor";
import { PLAYLIST_FILE_VERSION, type PlaylistFileInput } from "./playlist-file";

// A exportação do editor (T72): a playlist do token no formato de `playlist-file.ts`, o mesmo que o
// `pnpm seed:json` lê. Só quem tem o link de edição chega aqui, então o arquivo leva tudo o que
// quem cria escreveu, inclusive as faixas que ainda não chegaram. Fica de fora o que é da instância:
// slug, token, status, ouvintes, assinaturas, denúncias e o sorteio do bilhete.

type FileTrack = PlaylistFileInput["tracks"][number];

/** O primeiro link é o do YouTube quando há os dois, como no editor. */
function linksOf(track: Track): Pick<FileTrack, "url" | "altUrl"> {
  const youtube = track.youtubeId
    ? youtubeUrl(track.youtubeId, track.youtubeStart, track.youtubeMusic)
    : null;
  const spotify = track.spotifyId ? spotifyUrl(track.spotifyId) : null;
  // O banco garante ao menos um dos dois (`tracks_has_link`).
  if (youtube) return spotify ? { url: youtube, altUrl: spotify } : { url: youtube };
  return { url: spotify ?? "" };
}

function trackOf(track: Track, note: string | undefined, texts: TrackText[]): FileTrack {
  const text = (kind: TrackText["kind"]) => texts.find((row) => row.kind === kind);
  const lyrics = text("lyrics");
  const translation = text("translation");
  const chords = text("chords");
  return {
    ...linksOf(track),
    title: track.title,
    artist: track.artist,
    ...(note ? { note } : {}),
    ...(lyrics ? { lyrics: { lang: lyrics.lang, body: lyrics.body } } : {}),
    ...(translation ? { translation: { lang: translation.lang, body: translation.body } } : {}),
    ...(chords ? { chords: chords.body } : {}),
  };
}

export interface PlaylistExport {
  /** Para o nome do arquivo. */
  slug: string;
  /** Para quem duplica: a playlist removida pela moderação não volta como cópia. */
  status: Playlist["status"];
  file: PlaylistFileInput;
}

/** Chave errada dá 404. A playlist removida pela moderação também se exporta: o texto é de quem criou. */
export async function exportPlaylist(key: EditorKey): Promise<PlaylistExport> {
  const playlist = await findPlaylist(db, key); // 404 se a chave não abre nada

  const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
  const ids = tracks.map((track) => track.id);
  const [notes, textRows] = await Promise.all([
    notesRepo.getMany(db, ids),
    textsRepo.getMany(db, ids),
  ]);

  return {
    slug: playlist.slug,
    status: playlist.status,
    file: {
      version: PLAYLIST_FILE_VERSION,
      title: playlist.title,
      ...(playlist.description ? { description: playlist.description } : {}),
      ...(playlist.creatorName ? { creatorName: playlist.creatorName } : {}),
      ...(playlist.epilogue ? { epilogue: playlist.epilogue } : {}),
      timezone: playlist.timezone,
      releaseTime: playlist.releaseTime,
      startDate: playlist.startDate,
      calendarMode: playlist.calendarMode,
      dayLengthSeconds: playlist.dayLengthSeconds,
      theme: playlist.theme,
      tracks: tracks.map((track) =>
        trackOf(
          track,
          notes.get(track.id)?.body,
          textRows.filter((row) => row.trackId === track.id),
        ),
      ),
    },
  };
}
