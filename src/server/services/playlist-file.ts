import { z } from "zod";
import { firstReleaseAt, isRealDate, isValidTimezone } from "../../core/calendar";
import {
  MAX_CREATOR_NAME,
  MAX_DESCRIPTION,
  MAX_EPILOGUE,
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
import { DEFAULT_THEME, isTheme, type Theme } from "../../core/themes";
import { env } from "../env";

// O arquivo de uma playlist (03-modelo-de-dados.md, "Dados de exemplo"): o que o `pnpm seed:json`
// lê e o que a exportação do editor escreve (T72). Um formato só, para que exportar e semear de
// novo dê a mesma playlist. Não leva slug, token, ouvintes, assinaturas, denúncias nem o sorteio
// do bilhete: quem importa ganha tudo isso novo.

/** A versão que a exportação escreve. O arquivo sem `version` (o seed antigo) também vale. */
export const PLAYLIST_FILE_VERSION = 1;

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
    // Opcionais, como no editor: a faixa sem título ainda se publica, e quem cria preenche depois.
    title: z.string().trim().max(MAX_TRACK_TITLE).refine(noNul, NUL_MESSAGE).default(""),
    artist: z.string().trim().max(MAX_TRACK_ARTIST).refine(noNul, NUL_MESSAGE).default(""),
    note: z.string().max(MAX_NOTE).refine(noNul, NUL_MESSAGE).optional(),
    lyrics: text.optional(),
    translation: text.optional(),
    // A cifra não tem idioma (o editor a guarda como `und`).
    chords: z.string().max(MAX_TRACK_TEXT).refine(noNul, NUL_MESSAGE).optional(),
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
      chords: value.chords?.trim() ? value.chords : null,
    };
  });

export const playlistFile = z
  .strictObject({
    version: z.literal(PLAYLIST_FILE_VERSION).optional(),
    // Vazio só em rascunho, como no editor (01, "Limites de conteúdo").
    title: z.string().trim().max(MAX_PLAYLIST_TITLE).refine(noNul, NUL_MESSAGE).default(""),
    description: z.string().max(MAX_DESCRIPTION).refine(noNul, NUL_MESSAGE).optional(),
    creatorName: z.string().max(MAX_CREATOR_NAME).refine(noNul, NUL_MESSAGE).optional(),
    // O epílogo (T76): o bilhete sem música do dia N+1.
    epilogue: z.string().max(MAX_EPILOGUE).refine(noNul, NUL_MESSAGE).optional(),
    timezone: z
      .string()
      .refine(isValidTimezone, "fuso inválido (use um nome IANA, como America/Sao_Paulo)"),
    releaseTime: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "use o formato HH:mm"),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "use o formato AAAA-MM-DD")
      // O ano 0000 passava e o Postgres o recusava (500): o mesmo intervalo da API do editor (T106).
      .refine(isRealDate, "data inexistente"),
    calendarMode: z.enum(["fixed", "per_listener"]).default("fixed"),
    dayLengthSeconds: z.number().int().min(60).max(86_400).default(86_400),
    // O tema (T79). Arquivo sem tema, ou com um que esta instância não conhece, fica com o padrão:
    // o tema não muda nada do conteúdo, então não é motivo para recusar o arquivo.
    theme: z
      .unknown()
      .optional()
      .transform((value): Theme => (isTheme(value) ? value : DEFAULT_THEME)),
    publish: z.boolean().default(false),
    tracks: z.array(track).max(MAX_TRACKS),
  })
  .superRefine((value, ctx) => {
    // As regras de publicar do editor: título e ao menos uma faixa. O rascunho pode vir vazio.
    if (value.publish && value.title === "") {
      ctx.addIssue({ code: "custom", path: ["title"], message: "obrigatório para publicar" });
    }
    if (value.publish && value.tracks.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["tracks"],
        message: "publicar pede ao menos uma faixa",
      });
    }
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

/** O arquivo como se escreve (o que a exportação produz). */
export type PlaylistFileInput = z.input<typeof playlistFile>;
/** O arquivo validado, com os links já lidos. */
export type PlaylistFile = z.output<typeof playlistFile>;
