import { expect } from "vitest";
import { seededRandom } from "@/core/random";
import { prepareNote } from "@/core/reveal";
import type { Playlist, Track, TrackNote, TrackText } from "../db/schema";
import { toListenerView } from "../views/listener";

// As `ListenerView` dos testes de tela do ouvinte (a página da playlist e o encarte): cada faixa tem
// marcas `SEGREDO_*` em tudo o que é dela, para o teste provar que nada de uma faixa que ainda não
// chegou vai parar no HTML.

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const T0 = Date.UTC(2026, 11, 1); // a faixa 1 é liberada em 2026-12-01T00:00Z (fuso UTC, 00:00)

export const playlist = (over: Partial<Playlist> = {}): Playlist => ({
  id: "PLAYLIST_UUID_SEGREDO",
  slug: "doze-cancoes-k7qx9m2p",
  editTokenHash: "EDIT_TOKEN_HASH_SEGREDO",
  title: "Doze canções",
  description: "Uma música por dia",
  creatorName: "Ana",
  timezone: "UTC",
  releaseTime: "00:00",
  startDate: "2026-12-01",
  calendarMode: "fixed",
  dayLengthSeconds: 86_400,
  epilogue: null,
  repliesEnabled: false,
  theme: "sereno",
  ownerUserId: null,
  audience: "link",
  status: "published",
  publishedAt: new Date("2026-11-20T00:00:00Z"),
  removedAt: null,
  createdAt: new Date("2026-11-19T00:00:00Z"),
  updatedAt: new Date("2026-11-19T00:00:00Z"),
  ...over,
});

export const secrets = (n: number) => ({
  title: `SEGREDO_TITULO_${n}`,
  artist: `SEGREDO_ARTISTA_${n}`,
  cover: `https://img.example/SEGREDO_CAPA_${n}.jpg`,
  youtube: `yt${n}_AAAAAAA`,
  spotify: `SEGREDO_SPOTIFY_${n}`,
  note: `SEGREDO_BILHETE_${n} alfa beta gama delta epsilon`,
  lyrics: `SEGREDO_LETRA_${n}`,
  translation: `SEGREDO_TRADUCAO_${n}`,
  // Só com `chords: true` em `view`: a página da playlist mostra a cifra numa aba.
  chords: `{comment: SEGREDO_COMENTARIO_${n}}\n[G]SEGREDO_CIFRA_${n} [D]linha`,
});

export function view(
  count: number,
  now: number,
  over: { playlist?: Partial<Playlist>; started?: Date; note?: string; chords?: boolean } = {},
) {
  const tracks: Track[] = [];
  const notes = new Map<string, TrackNote>();
  const texts = new Map<string, TrackText[]>();
  for (let n = 1; n <= count; n++) {
    const s = { ...secrets(n), ...(over.note === undefined ? {} : { note: over.note }) };
    const id = `TRACK_UUID_${n}`;
    const at = new Date("2026-11-19T00:00:00Z");
    tracks.push({
      id,
      playlistId: "PLAYLIST_UUID_SEGREDO",
      position: n,
      title: s.title,
      artist: s.artist,
      coverUrl: s.cover,
      youtubeId: s.youtube,
      youtubeStart: 0,
      youtubeMusic: false,
      spotifyId: s.spotify,
      linkStatus: "ok",
      linkCheckedAt: null,
      createdAt: at,
      updatedAt: at,
    });
    notes.set(id, {
      trackId: id,
      body: s.note,
      ...prepareNote(s.note, seededRandom(n)),
      updatedAt: at,
    });
    texts.set(
      id,
      (over.chords
        ? (["lyrics", "translation", "chords"] as const)
        : (["lyrics", "translation"] as const)
      ).map((kind) => ({
        id: `TEXT_${kind}_${n}`,
        trackId: id,
        kind,
        lang: kind === "chords" ? "und" : "pt-BR",
        body: s[kind],
        updatedAt: at,
      })),
    );
  }
  return toListenerView({
    playlist: playlist(over.playlist),
    tracks,
    notes,
    texts,
    listenerStartedAt: over.started ?? null,
    now: new Date(now),
  });
}

/** Nada de uma faixa ainda não liberada pode estar no HTML (07). */
export function expectNoSpoilerOf(html: string, n: number) {
  const s = secrets(n);
  for (const secret of [
    s.title,
    s.artist,
    s.cover,
    s.youtube,
    s.spotify,
    s.note,
    s.lyrics,
    s.translation,
    `SEGREDO_CIFRA_${n}`,
    `SEGREDO_COMENTARIO_${n}`,
  ]) {
    expect(html, `faixa ${n}: ${secret}`).not.toContain(secret);
  }
  expect(html).not.toContain(`TRACK_UUID_${n}`);
}
