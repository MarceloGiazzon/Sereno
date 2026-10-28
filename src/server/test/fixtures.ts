// Cenário de teste compartilhado pelos testes de integração: uma playlist com faixas em que
// TODO campo tem um marcador único e fácil de procurar (SEGREDO_TITULO_3, yt3_AAAAAAA…).
// Se um marcador de uma faixa não liberada aparecer em qualquer resposta, é vazamento.
// Só para testes: importa o cliente do banco.

import { seededRandom } from "../../core/random";
import { prepareNote } from "../../core/reveal";
import { db } from "../db/client";
import type { Playlist } from "../db/schema";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";

export const DAY = 86_400_000;
/** 2026-12-01T00:00Z: com fuso UTC às 00:00, a faixa 1 é liberada neste instante e a n em T0 + (n − 1) dias. */
export const T0 = Date.UTC(2026, 11, 1);
export const at = (ms: number) => new Date(ms);

export const noteBody = (n: number) => `SEGREDO_BILHETE_${n} alfa beta gama delta epsilon`;

/** Todos os textos que só podem aparecer depois da liberação da faixa `n`. */
export const secrets = (n: number) => [
  `SEGREDO_TITULO_${n}`,
  `SEGREDO_ARTISTA_${n}`,
  `https://img.example/SEGREDO_CAPA_${n}.jpg`,
  `yt${n}_AAAAAAA`,
  `SEGREDO_SPOTIFY_${n}`,
  noteBody(n),
  `SEGREDO_LETRA_${n}`,
  `SEGREDO_TRADUCAO_${n}`,
  `SEGREDO_CIFRA_${n}`,
];

/** A faixa `n` já foi liberada em `now`? Conta direta, independente do código testado. */
export const isReleased = (n: number, now: Date) => now.getTime() >= T0 + (n - 1) * DAY;

let counter = 0;

/** Cria uma playlist publicada (calendário fixo, UTC 00:00, início em 2026-12-01) com `trackCount` faixas. */
export async function seedPlaylist(
  over: Partial<playlistsRepo.NewPlaylist> = {},
  trackCount = 5,
): Promise<Playlist> {
  counter += 1;
  const playlist = await playlistsRepo.insert(db, {
    slug: `lista-${counter}`,
    editTokenHash: `hash-${counter}`,
    title: "Doze canções",
    description: "Uma música por dia",
    creatorName: "Ana",
    timezone: "UTC",
    releaseTime: "00:00",
    startDate: "2026-12-01",
    status: "published",
    publishedAt: at(T0 - 10 * DAY),
    ...over,
  });
  for (let n = 1; n <= trackCount; n++) {
    const track = await tracksRepo.insertAtEnd(db, playlist.id, {
      title: `SEGREDO_TITULO_${n}`,
      artist: `SEGREDO_ARTISTA_${n}`,
      coverUrl: `https://img.example/SEGREDO_CAPA_${n}.jpg`,
      youtubeId: `yt${n}_AAAAAAA`,
      spotifyId: `SEGREDO_SPOTIFY_${n}`,
    });
    await notesRepo.upsert(db, track.id, {
      body: noteBody(n),
      ...prepareNote(noteBody(n), seededRandom(n)),
    });
    await textsRepo.upsert(db, track.id, "lyrics", "pt-BR", `SEGREDO_LETRA_${n}`);
    await textsRepo.upsert(db, track.id, "translation", "es", `SEGREDO_TRADUCAO_${n}`);
    await textsRepo.upsert(db, track.id, "chords", "pt-BR", `SEGREDO_CIFRA_${n}`);
  }
  return playlist;
}
