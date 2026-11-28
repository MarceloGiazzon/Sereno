import { z } from "zod";
import {
  MAX_DISPLAY_NAME,
  MAX_EMAIL,
  MAX_PASSWORD,
  MIN_PASSWORD,
  normalizeEmail,
} from "../../core/auth";
import { isRealDate, isValidTimezone } from "../../core/calendar";
import {
  MAX_CREATOR_NAME,
  MAX_DESCRIPTION,
  MAX_EPILOGUE,
  MAX_INVITES_PER_REQUEST,
  MAX_INVITE_LABEL,
  MAX_NOTE,
  MAX_PLAYLIST_TITLE,
  MAX_REPLY,
  MAX_REPORT_DETAILS,
  MAX_TRACKS,
  MAX_TRACK_ARTIST,
  MAX_TRACK_TEXT,
  MAX_TRACK_TITLE,
  MAX_URL,
  REPORT_REASONS,
  containsNul,
} from "../../core/limits";
import { THEMES } from "../../core/themes";
import { env } from "../env";

// Entrada das rotas do criador (05-api.md), com os limites de `core/limits`. As rotas validam aqui
// e entregam ao serviço o tipo já pronto; um `ZodError` vira 400 `VALIDATION` em `handle()`.
// Todo texto digitado recusa o U+0000, que o Postgres não guarda (senão seria um erro 500).

const NUL_MESSAGE = "não pode conter o caractere nulo (U+0000)";

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !containsNul(value), NUL_MESSAGE);

const isLanguage = (lang: string) => {
  try {
    return Intl.getCanonicalLocales(lang).length === 1;
  } catch {
    return false;
  }
};

const language = z
  .string()
  .min(2)
  .max(10)
  .refine(isLanguage, "idioma inválido (use uma tag como pt-BR, es ou en)");

const timezone = z
  .string()
  .max(64)
  .refine(isValidTimezone, "fuso inválido (use um nome IANA, como America/Sao_Paulo)");

const startDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "use o formato AAAA-MM-DD")
  .refine(isRealDate, "data inexistente");

const releaseTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use o formato HH:mm");

/** `POST /api/playlists` */
export const createPlaylistBody = z.strictObject({
  inviteCode: z.string().max(200).optional(),
  timezone: timezone.optional(),
});

/** `POST /api/edit/:token/duplicate`: o corpo é opcional; o código só é pedido depois das playlists grátis (T144). */
export const duplicatePlaylistBody = z.strictObject({
  inviteCode: z.string().max(200).optional(),
});

/** `POST /api/playlists/import`: o arquivo é validado depois, campo a campo, por `playlist-file.ts`. */
export const importPlaylistBody = z.strictObject({
  inviteCode: z.string().max(200).optional(),
  // Opcional aqui só para que a falta dele também saia como "O arquivo", na língua de quem pediu.
  file: z.unknown().optional(),
});

/** `PATCH /api/edit/:token`: todos os campos são opcionais, mas nenhum campo desconhecido passa. */
export const playlistPatch = z
  .strictObject({
    title: text(MAX_PLAYLIST_TITLE),
    description: text(MAX_DESCRIPTION).nullable(),
    creatorName: text(MAX_CREATOR_NAME).nullable(),
    timezone,
    releaseTime,
    startDate,
    calendarMode: z.enum(["fixed", "per_listener"]),
    dayLengthSeconds: z.number().int().min(60).max(86_400),
    epilogue: text(MAX_EPILOGUE).nullable(),
    /** Quem ouve pode responder ao bilhete (T78). */
    repliesEnabled: z.boolean(),
    /** O tema da página de quem ouve (T79). */
    theme: z.enum(THEMES),
    /** Quem pode ouvir (M9, D8): quem tiver o link, ou só quem foi convidado. */
    audience: z.enum(["link", "invite"]),
  })
  .partial()
  .superRefine((value, ctx) => {
    const seconds = value.dayLengthSeconds;
    if (seconds !== undefined && seconds !== 86_400 && !env().ALLOW_SHORT_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["dayLengthSeconds"],
        message: "dias mais curtos que 24 h só com ALLOW_SHORT_DAYS=1 (é para a demonstração)",
      });
    }
  });

/** "Para quem" de um convite: aparado, no máximo 60 caracteres. Vazio só vale no `PATCH` (o de gerar descarta). */
const inviteLabel = text(500)
  .transform((value) => value.trim())
  .pipe(z.string().max(MAX_INVITE_LABEL));

/**
 * `POST /api/edit/:token/invites` (M9, 12 · 8.7): ou os nomes ("um por linha": até 50, os vazios saem no serviço) ou só
 * quantos convites sem nome (1 a 50). Nunca os dois.
 */
export const generateInvitesBody = z.union([
  z.strictObject({ labels: z.array(inviteLabel).min(1).max(MAX_INVITES_PER_REQUEST) }),
  z.strictObject({ count: z.number().int().min(1).max(MAX_INVITES_PER_REQUEST) }),
]);

/** `PATCH /api/edit/:token/invites/:inviteId` */
export const inviteLabelBody = z.strictObject({ label: inviteLabel });

/** `POST /api/edit/:token/tracks` */
export const addTrackBody = z.strictObject({
  url: z.string().min(1).max(MAX_URL),
  altUrl: z.string().max(MAX_URL).nullish(),
});

const langText = z.strictObject({ lang: language, body: text(MAX_TRACK_TEXT) });

/** `PATCH /api/edit/:token/tracks/:trackId`. `null` remove o link ou o texto. */
export const trackPatch = z
  .strictObject({
    title: text(MAX_TRACK_TITLE),
    artist: text(MAX_TRACK_ARTIST),
    youtubeUrl: z.string().max(MAX_URL).nullable(),
    spotifyUrl: z.string().max(MAX_URL).nullable(),
    note: text(MAX_NOTE),
    lyrics: langText.nullable(),
    translation: langText.nullable(),
    chords: z.strictObject({ body: text(MAX_TRACK_TEXT) }).nullable(),
  })
  .partial();

/** `PUT /api/edit/:token/tracks/order` */
export const reorderBody = z.strictObject({
  trackIds: z.array(z.string().max(64)).max(MAX_TRACKS),
});

/** `POST /api/links/resolve` */
export const resolveLinkBody = z.strictObject({ url: z.string().min(1).max(MAX_URL) });

/** `POST /api/reports` */
export const reportBody = z.strictObject({
  slug: z.string().min(1).max(80),
  reason: z.enum(REPORT_REASONS),
  details: text(MAX_REPORT_DETAILS).nullish(),
});

/** `POST /api/p/:slug/tracks/:position/reply`: o texto sai aparado e não pode ficar vazio. */
export const replyBody = z.strictObject({
  body: text(MAX_REPLY).refine((value) => value.trim() !== "", "a resposta não pode ficar vazia"),
});

/** `POST /api/admin/playlists/:id`. Só `resolve-report` leva `reportId`. */
export const adminAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("remove") }),
  z.strictObject({ action: z.literal("restore") }),
  z.strictObject({ action: z.literal("resolve-report"), reportId: z.uuid() }),
]);

export type CreatePlaylistInput = z.infer<typeof createPlaylistBody>;
export type PlaylistPatch = z.infer<typeof playlistPatch>;

const CALENDAR_FIELDS = [
  "timezone",
  "releaseTime",
  "startDate",
  "calendarMode",
  "dayLengthSeconds",
] as const satisfies readonly (keyof PlaylistPatch)[];

/**
 * Os campos que mexem nos instantes de liberação: os do calendário e o epílogo, que é a liberação N+1
 * (T77). Pôr, mudar ou apagar o epílogo cria ou tira um instante de aviso.
 */
const RELEASE_FIELDS = [
  ...CALENDAR_FIELDS,
  "epilogue",
] as const satisfies readonly (keyof PlaylistPatch)[];

/** A mudança mexe nos instantes de liberação? (Título e textos não: não há por que replanejar avisos.) */
export const touchesReleases = (patch: PlaylistPatch): boolean =>
  RELEASE_FIELDS.some((field) => patch[field] !== undefined);
export type AddTrackInput = z.infer<typeof addTrackBody>;
export type TrackPatch = z.infer<typeof trackPatch>;
export type ReportInput = z.infer<typeof reportBody>;
export type ReplyInput = z.infer<typeof replyBody>;
export type AdminAction = z.infer<typeof adminAction>;

// --- Conta (M9, 12 · seção 9.2) ---

/** Um e-mail já normalizado (`normalizeEmail`); o que não tem a forma de um e-mail é 400. */
const normalizedEmail = z
  .string()
  .max(MAX_EMAIL)
  .transform((value, ctx) => {
    const email = normalizeEmail(value);
    if (email === null) {
      ctx.addIssue({ code: "custom", message: "e-mail inválido" });
      return z.NEVER;
    }
    return email;
  });

const newPassword = z.string().min(MIN_PASSWORD).max(MAX_PASSWORD);

/** `next` é só um caminho deste site: quem usa passa por `safeNextPath`, aqui só se limita o tamanho. */
const nextPath = z.string().max(300).optional();

/** `POST /api/auth/signup` */
export const signupBody = z.strictObject({
  email: normalizedEmail,
  password: newPassword,
  displayName: text(MAX_DISPLAY_NAME)
    .transform((value) => value.trim())
    .pipe(z.string().min(1)),
  next: nextPath,
});

/** `POST /api/auth/resend` e `POST /api/auth/forgot` */
export const emailBody = z.strictObject({ email: normalizedEmail });

/** `POST /api/auth/verify`: o token com a forma errada não é erro de validação, é `TOKEN_INVALID`. */
export const verifyBody = z.strictObject({ token: z.string().max(200), next: nextPath });

/** `POST /api/auth/login`: o e-mail sem forma de e-mail é só "credenciais erradas", não 400. */
export const loginBody = z.strictObject({
  email: z.string().max(MAX_EMAIL),
  password: z.string().min(1).max(MAX_PASSWORD),
  next: nextPath,
});

/** `POST /api/auth/reset` */
export const resetBody = z.strictObject({ token: z.string().max(200), password: newPassword });

/** `PATCH /api/me`: os dois campos são opcionais, mas nenhum campo desconhecido passa. */
export const profilePatch = z.strictObject({
  displayName: text(MAX_DISPLAY_NAME)
    .transform((value) => value.trim())
    .pipe(z.string().min(1))
    .optional(),
  locale: z.enum(["pt-BR", "es", "en"]).optional(),
});

/** `POST /api/me/password`: a senha atual só é exigida de quem já tem senha (o serviço confere). */
export const passwordChangeBody = z.strictObject({
  currentPassword: z.string().max(MAX_PASSWORD).optional(),
  newPassword: newPassword,
});

/** `POST /api/me/email`: só para conta sem e-mail. */
export const addEmailBody = z.strictObject({ email: normalizedEmail });

/**
 * `POST /api/me/claims` (T130): os tokens de convite que o aparelho guardava em `sereno-received`. Até 200; um item
 * com a forma errada não derruba o lote (o serviço o ignora).
 */
export const claimsBody = z.strictObject({
  tokens: z.array(z.string().max(100)).max(200),
});

/**
 * `POST /api/me/playlists/attach`: os links de edição que o aparelho tinha em “Minhas playlists”. Até 100; um item
 * com a forma errada não derruba o lote (o serviço o ignora).
 */
export const attachPlaylistsBody = z.strictObject({
  editTokens: z.array(z.string().max(100)).max(100),
});

/** `DELETE /api/me`: o que a pessoa digitou para confirmar, e se as playlists dela saem junto. */
export const deleteAccountBody = z.strictObject({
  confirm: z.string().max(300),
  deletePlaylists: z.boolean(),
});

export type SignupInput = z.infer<typeof signupBody>;
export type LoginInput = z.infer<typeof loginBody>;
