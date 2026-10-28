import { z } from "zod";
import { firstReleaseAt, isValidTimezone } from "../../core/calendar";
import {
  MAX_CREATOR_NAME,
  MAX_DESCRIPTION,
  MAX_NOTE,
  MAX_PLAYLIST_TITLE,
  MAX_TRACKS,
  MAX_TRACK_ARTIST,
  MAX_TRACK_TEXT,
  MAX_TRACK_TITLE,
  MAX_URL,
  containsNul,
} from "../../core/limits";
import { parseMusicLink } from "../../core/links";
import { cryptoRandom } from "../../core/random";
import { prepareNote } from "../../core/reveal";
import { makeSlug } from "../../core/slug";
import { db } from "../db/client";
import { env } from "../env";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { hashToken, newToken } from "../security/tokens";

// Cria uma playlist inteira a partir de um JSON (03-modelo-de-dados.md, "Dados de exemplo").
// Serve ao `pnpm seed:json` (a rota do advento) e, depois, aos testes E2E.
// Valida tudo antes de tocar no banco e grava numa transação só: ou entra tudo, ou nada.

const isLanguage = (lang: string) => {
  try {
    return Intl.getCanonicalLocales(lang).length === 1;
  } catch {
    return false;
  }
};

const noNul = (value: string) => !containsNul(value);
const NUL_MESSAGE = "não pode conter o caractere nulo (U+0000)";

const text = z.strictObject({
  lang: z.string().max(35).refine(isLanguage, "idioma inválido (use uma tag como pt-BR, es ou en)"),
  body: z.string().min(1).max(MAX_TRACK_TEXT).refine(noNul, NUL_MESSAGE),
});

const track = z
  .strictObject({
    url: z.string().min(1).max(MAX_URL),
    altUrl: z.string().max(MAX_URL).optional(),
    // Obrigatórios por enquanto: a busca automática de metadados (T23) ainda não existe.
    title: z.string().trim().min(1, "obrigatório").max(MAX_TRACK_TITLE).refine(noNul, NUL_MESSAGE),
    artist: z
      .string()
      .trim()
      .min(1, "obrigatório")
      .max(MAX_TRACK_ARTIST)
      .refine(noNul, NUL_MESSAGE),
    note: z.string().max(MAX_NOTE).refine(noNul, NUL_MESSAGE).optional(),
    lyrics: text.optional(),
    translation: text.optional(),
  })
  .transform((value, ctx) => {
    const primary = parseMusicLink(value.url);
    const alt = value.altUrl ? parseMusicLink(value.altUrl) : null;

    const issue = (path: "url" | "altUrl", message: string) => {
      ctx.addIssue({ code: "custom", path: [path], message });
      return z.NEVER;
    };
    const check = (link: typeof primary, path: "url" | "altUrl") => {
      if (!link) return issue(path, "não é um link de faixa do YouTube nem do Spotify");
      if (link.platform === "spotify" && link.id === null) {
        return issue(
          path,
          "link curto do Spotify: cole o endereço completo open.spotify.com/track/…",
        );
      }
      return link;
    };

    const first = check(primary, "url");
    if (value.altUrl) {
      const second = check(alt, "altUrl");
      if (first.platform === second.platform) {
        return issue("altUrl", "o link alternativo precisa ser de outra plataforma");
      }
    }

    const youtube = [first, alt].find((l) => l?.platform === "youtube");
    const spotify = [first, alt].find((l) => l?.platform === "spotify");
    return {
      title: value.title,
      artist: value.artist,
      youtubeId: youtube?.platform === "youtube" ? youtube.id : null,
      youtubeStart: youtube?.platform === "youtube" ? youtube.start : 0,
      youtubeMusic: youtube?.platform === "youtube" ? youtube.music : false,
      spotifyId: spotify?.platform === "spotify" ? spotify.id : null,
      note: value.note?.trim() ? value.note : null,
      lyrics: value.lyrics ?? null,
      translation: value.translation ?? null,
    };
  });

const playlistFile = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, "obrigatório")
      .max(MAX_PLAYLIST_TITLE)
      .refine(noNul, NUL_MESSAGE),
    description: z.string().max(MAX_DESCRIPTION).refine(noNul, NUL_MESSAGE).optional(),
    creatorName: z.string().max(MAX_CREATOR_NAME).refine(noNul, NUL_MESSAGE).optional(),
    timezone: z
      .string()
      .refine(isValidTimezone, "fuso inválido (use um nome IANA, como America/Sao_Paulo)"),
    releaseTime: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "use o formato HH:mm"),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use o formato AAAA-MM-DD"),
    calendarMode: z.enum(["fixed", "per_listener"]).default("fixed"),
    dayLengthSeconds: z.number().int().min(60).max(86_400).default(86_400),
    publish: z.boolean().default(false),
    tracks: z.array(track).min(1).max(MAX_TRACKS),
  })
  .superRefine((value, ctx) => {
    if (value.dayLengthSeconds !== 86_400 && !env().ALLOW_SHORT_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["dayLengthSeconds"],
        message: "dias mais curtos que 24 h só com ALLOW_SHORT_DAYS=1 (é para a demonstração)",
      });
    }
    if (isValidTimezone(value.timezone)) {
      try {
        firstReleaseAt({ ...value, mode: "fixed" });
      } catch {
        ctx.addIssue({ code: "custom", path: ["startDate"], message: "data inexistente" });
      }
    }
  });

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
  const status = file.publish ? "published" : "draft";
  const editToken = newToken();
  // O slug definitivo nasce na publicação, do título; o rascunho tem um provisório.
  const slug = makeSlug(file.publish ? file.title : "rascunho", cryptoRandom);

  await db.transaction(async (tx) => {
    const playlist = await playlistsRepo.insert(tx, {
      slug,
      editTokenHash: hashToken(editToken),
      title: file.title,
      description: file.description ?? null,
      creatorName: file.creatorName ?? null,
      timezone: file.timezone,
      releaseTime: file.releaseTime,
      startDate: file.startDate,
      calendarMode: file.calendarMode,
      dayLengthSeconds: file.dayLengthSeconds,
      status,
      publishedAt: file.publish ? now : null,
    });

    for (const item of file.tracks) {
      const created = await tracksRepo.insertAtEnd(tx, playlist.id, {
        title: item.title,
        artist: item.artist,
        youtubeId: item.youtubeId,
        youtubeStart: item.youtubeStart,
        youtubeMusic: item.youtubeMusic,
        spotifyId: item.spotifyId,
      });
      if (item.note) {
        await notesRepo.upsert(tx, created.id, { body: item.note, ...prepareNote(item.note) });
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
    }
  });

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
