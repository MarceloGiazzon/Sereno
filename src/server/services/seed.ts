import { cryptoRandom } from "../../core/random";
import { prepareNote } from "../../core/reveal";
import { makeSlug } from "../../core/slug";
import { db } from "../db/client";
import { env } from "../env";
import * as notesRepo from "../repos/notes";
import type { NoteValues } from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { hashToken, newToken } from "../security/tokens";
import { NO_LANGUAGE } from "./editor";
import { playlistFile, type PlaylistFile } from "./playlist-file";

// Cria uma playlist inteira a partir de um JSON (03-modelo-de-dados.md, "Dados de exemplo"; o
// esquema está em `playlist-file.ts`). Serve ao `pnpm seed:json` (a rota do advento) e aos testes
// E2E. Valida tudo antes de tocar no banco e grava numa transação só: ou entra tudo, ou nada.

export interface SeedResult {
  slug: string;
  status: "draft" | "published";
  trackCount: number;
  /** O token de edição em claro: só existe aqui. No banco fica o hash. */
  editToken: string;
  publicUrl: string;
  editUrl: string;
}

/** Lança `ZodError` se o JSON não valer. Cada chamada cria uma playlist nova. */
export async function seedPlaylistFromJson(input: unknown, now = new Date()): Promise<SeedResult> {
  const file = playlistFile.parse(input);
  const { slug, status, editToken } = await insertPlaylistFile(file, now);
  const base = env().publicUrl;
  return {
    slug,
    status,
    trackCount: file.tracks.length,
    editToken,
    publicUrl: `${base}/p/${slug}`,
    editUrl: `${base}/e/${editToken}`,
  };
}

/** O sorteio de um bilhete que já foi visto embaralhado, com o texto a que ele pertence. */
export type StoredDraw = NoteValues;

export interface InsertOptions {
  /**
   * Sorteios a manter, pelo índice da faixa no arquivo (T101). Vale só se o texto do bilhete do
   * arquivo é o mesmo do sorteio; sem sorteio para o índice, o bilhete sorteia de novo.
   */
  draws?: ReadonlyMap<number, StoredDraw>;
  /** A conta que passa a ser dona da playlist (importar e duplicar com a sessão aberta, M9). */
  ownerUserId?: string | null;
}

/**
 * Grava um arquivo já validado como uma playlist nova, com slug e token novos e o bilhete sorteado de
 * novo, salvo os de `options.draws`. O seed, a importação do editor (T73) e o duplicar passam por aqui.
 */
export async function insertPlaylistFile(
  file: PlaylistFile,
  now: Date,
  options: InsertOptions = {},
): Promise<Pick<SeedResult, "slug" | "status" | "editToken">> {
  const status = file.publish ? "published" : "draft";
  const editToken = newToken();
  // O slug definitivo nasce na publicação, do título; o rascunho tem um provisório.
  const slug = makeSlug(file.publish ? file.title : "rascunho", cryptoRandom);

  await db.transaction(async (tx) => {
    const playlist = await playlistsRepo.insert(tx, {
      slug,
      editTokenHash: hashToken(editToken),
      ownerUserId: options.ownerUserId ?? null,
      title: file.title,
      description: file.description ?? null,
      creatorName: file.creatorName ?? null,
      epilogue: file.epilogue?.trim() ? file.epilogue : null,
      timezone: file.timezone,
      releaseTime: file.releaseTime,
      startDate: file.startDate,
      calendarMode: file.calendarMode,
      dayLengthSeconds: file.dayLengthSeconds,
      theme: file.theme,
      status,
      publishedAt: file.publish ? now : null,
    });

    for (const [index, item] of file.tracks.entries()) {
      const created = await tracksRepo.insertAtEnd(tx, playlist.id, {
        title: item.title,
        artist: item.artist,
        youtubeId: item.youtubeId,
        youtubeStart: item.youtubeStart,
        youtubeMusic: item.youtubeMusic,
        spotifyId: item.spotifyId,
      });
      if (item.note) {
        const kept = options.draws?.get(index);
        await notesRepo.upsert(
          tx,
          created.id,
          kept && kept.body === item.note ? kept : { body: item.note, ...prepareNote(item.note) },
        );
      }
      if (item.lyrics) {
        await textsRepo.upsert(tx, created.id, "lyrics", item.lyrics.lang, item.lyrics.body);
      }
      if (item.translation) {
        await textsRepo.upsert(
          tx,
          created.id,
          "translation",
          item.translation.lang,
          item.translation.body,
        );
      }
      if (item.chords) {
        await textsRepo.upsert(tx, created.id, "chords", NO_LANGUAGE, item.chords);
      }
    }
  });

  return { slug, status, editToken };
}
