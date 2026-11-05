import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  index,
} from "drizzle-orm/pg-core";
import { DEFAULT_THEME, THEMES } from "../../core/themes";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const calendarMode = pgEnum("calendar_mode", ["fixed", "per_listener"]);
export const playlistStatus = pgEnum("playlist_status", [
  "draft",
  "published",
  "paused",
  "removed",
]);
/** Quem pode ouvir (M9, D8): quem tiver o link, ou só quem tem um convite resgatado. */
export const playlistAudience = pgEnum("playlist_audience", ["link", "invite"]);
export const authProvider = pgEnum("auth_provider", ["google", "facebook"]);
export const emailTokenKind = pgEnum("email_token_kind", ["verify", "reset"]);
export const inviteStatus = pgEnum("invite_status", ["pending", "claimed", "revoked"]);
export const linkStatus = pgEnum("link_status", ["unknown", "ok", "broken"]);
export const textKind = pgEnum("text_kind", ["lyrics", "translation", "chords"]);
export const reportReason = pgEnum("report_reason", ["copyright", "offensive", "spam", "other"]);

/** Uma pessoa registrada (M9). A conta é opcional: sem ela tudo segue pelo link de edição. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Normalizado (`normalizeEmail`). Nulo em conta criada pelo Facebook (R26-1). */
    email: text("email"),
    emailVerifiedAt: ts("email_verified_at"),
    /** `scrypt$N$r$p$sal$hash`. Nulo se a conta só entra por Google ou Facebook. */
    passwordHash: text("password_hash"),
    displayName: text("display_name").notNull().default(""),
    /** A língua dos e-mails: a da interface quando a conta foi criada; muda em Conta. */
    locale: text("locale").notNull().default("pt-BR"),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: ts("locked_until"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_uq").on(t.email), // vários nulos são permitidos no Postgres
    check("users_display_name", sql`char_length(${t.displayName}) <= 60`),
  ],
);

/** A ligação de uma conta com o Google ou o Facebook (o id da pessoa naquele provedor). */
export const authIdentities = pgTable(
  "auth_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: authProvider("provider").notNull(),
    /** O `sub` do Google ou o `id` do Facebook. Nunca o e-mail. */
    providerUserId: text("provider_user_id").notNull(),
    /** O e-mail que o provedor mandou ao ligar (só para mostrar em Conta). */
    email: text("email"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("auth_identities_provider_uq").on(t.provider, t.providerUserId),
    uniqueIndex("auth_identities_user_provider_uq").on(t.userId, t.provider),
  ],
);

/** O "estar logado" num navegador. No banco só o hash do token do cookie. */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    /** Desliza: `lastSeenAt + 30 dias`, nunca além de `createdAt + 365 dias` (R26-4). */
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Token de uso único do e-mail (verificar o endereço ou redefinir a senha). Só o hash. */
export const emailTokens = pgTable(
  "email_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: emailTokenKind("kind").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("email_tokens_user_kind_idx").on(t.userId, t.kind)],
);

export const playlists = pgTable(
  "playlists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    editTokenHash: text("edit_token_hash").notNull().unique(), // sha256 hex do token de edição
    title: text("title").notNull().default(""),
    description: text("description"),
    creatorName: text("creator_name"),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"), // IANA
    releaseTime: text("release_time").notNull().default("08:00"), // "HH:mm" no fuso acima
    startDate: date("start_date", { mode: "string" }).notNull(), // "YYYY-MM-DD"
    calendarMode: calendarMode("calendar_mode").notNull().default("fixed"),
    dayLengthSeconds: integer("day_length_seconds").notNull().default(86400),
    /** O epílogo (T76): um bilhete sem música, liberado no instante da posição N+1. */
    epilogue: text("epilogue"),
    /** Quem ouve pode responder ao bilhete (T78). Vem desligado; o operador pode bloquear na instância. */
    repliesEnabled: boolean("replies_enabled").notNull().default(false),
    /** O tema da página de quem ouve (T79). Um id de `THEMES`; o servidor valida, o banco não. */
    theme: text("theme", { enum: THEMES }).notNull().default(DEFAULT_THEME),
    status: playlistStatus("status").notNull().default("draft"),
    /** A conta que criou a playlist ou a trouxe para si; nulo se foi criada sem conta (M9). */
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    audience: playlistAudience("audience").notNull().default("link"),
    publishedAt: ts("published_at"),
    removedAt: ts("removed_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("playlists_day_length", sql`${t.dayLengthSeconds} between 60 and 86400`),
    check("playlists_release_time", sql`${t.releaseTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check("playlists_epilogue", sql`char_length(${t.epilogue}) between 1 and 600`),
    index("playlists_owner_idx").on(t.ownerUserId),
  ],
);

export const tracks = pgTable(
  "tracks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playlistId: uuid("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    position: integer("position").notNull(), // 1..N, contíguo
    title: text("title").notNull().default(""),
    artist: text("artist").notNull().default(""),
    coverUrl: text("cover_url"),
    youtubeId: text("youtube_id"),
    youtubeStart: integer("youtube_start").notNull().default(0), // segundos
    youtubeMusic: boolean("youtube_music").notNull().default(false),
    spotifyId: text("spotify_id"),
    linkStatus: linkStatus("link_status").notNull().default("unknown"),
    linkCheckedAt: ts("link_checked_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tracks_playlist_position_uq").on(t.playlistId, t.position),
    check("tracks_has_link", sql`${t.youtubeId} is not null or ${t.spotifyId} is not null`),
    check("tracks_position_positive", sql`${t.position} >= 1`),
  ],
);

/** Bilhete. A permutação NUNCA vai ao cliente; só o resultado de revealTokens(). */
export const trackNotes = pgTable("track_notes", {
  trackId: uuid("track_id")
    .primaryKey()
    .references(() => tracks.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  // Por palavras, por letras (menos de 5 palavras, D-021) ou sem embaralhar (D-003, D-019). Uma linha de
  // antes da T58 é `words`, e o servidor confere o mínimo de peças também na leitura.
  mode: text("mode").$type<"words" | "letters" | "none">().notNull().default("words"),
  tokens: jsonb("tokens").$type<string[]>().notNull(),
  initialOrder: jsonb("initial_order").$type<number[]>().notNull(),
  settleOrder: jsonb("settle_order").$type<number[]>().notNull(),
  tokenIds: jsonb("token_ids").$type<string[]>().notNull(),
  /** Modo `letters`: quantas letras tem cada palavra. */
  groups: jsonb("groups").$type<number[]>(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const trackTexts = pgTable(
  "track_texts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    kind: textKind("kind").notNull(),
    lang: text("lang").notNull(), // BCP 47: "pt-BR", "es", "en"…
    body: text("body").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("track_texts_track_kind_uq").on(t.trackId, t.kind)],
);

/** Ouvinte anônimo do modo presente. O token fica em cookie; aqui só o hash. */
export const listeners = pgTable(
  "listeners",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playlistId: uuid("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    startedAt: ts("started_at").notNull().defaultNow(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("listeners_playlist_idx").on(t.playlistId)],
);

/** Convite de uso único de uma playlist só para convidados (M9). O código fica em texto (D11). */
export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playlistId: uuid("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    /** 24 caracteres base62 (`newToken()`), em texto (D11). */
    code: text("code").notNull().unique(),
    /** "Para quem", escrito por quem cria. Só o editor vê. */
    label: text("label").notNull().default(""),
    status: inviteStatus("status").notNull().default("pending"),
    claimedAt: ts("claimed_at"),
    claimedUserId: uuid("claimed_user_id").references(() => users.id, { onDelete: "set null" }),
    /** sha256 do token do aparelho que resgatou. */
    claimTokenHash: text("claim_token_hash").unique(),
    /** Modo presente: o ouvinte deste convite (o dia 1 dele), em qualquer aparelho (T131). */
    listenerId: uuid("listener_id").references(() => listeners.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("invites_playlist_idx").on(t.playlistId),
    index("invites_claimed_user_idx").on(t.claimedUserId),
    check("invites_label", sql`char_length(${t.label}) <= 60`),
  ],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playlistId: uuid("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    listenerId: uuid("listener_id").references(() => listeners.id, { onDelete: "cascade" }),
    /** O convite pelo qual o aviso foi pedido; revogar ou reabrir o convite apaga o aviso (T131). */
    inviteId: uuid("invite_id").references(() => invites.id, { onDelete: "cascade" }),
    // Um aparelho (endpoint) pode assinar várias playlists: a unicidade é por playlist e endpoint.
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** A língua da interface de quem assinou: o aviso sai nela (D-015). */
    locale: text("locale").notNull().default("pt-BR"),
    lastNotifiedPosition: integer("last_notified_position").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    /** O instante da primeira falha da sequência atual (nulo se o último envio deu certo). */
    failingSince: ts("failing_since"),
    /** Um envio em andamento reservou a linha até este instante; vence sozinho se o processo cair (T97). */
    claimedUntil: ts("claimed_until"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("push_playlist_idx").on(t.playlistId),
    uniqueIndex("push_playlist_endpoint_uq").on(t.playlistId, t.endpoint),
  ],
);

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  playlistId: uuid("playlist_id")
    .notNull()
    .references(() => playlists.id, { onDelete: "cascade" }),
  reason: reportReason("reason").notNull(),
  details: text("details"),
  createdAt: ts("created_at").notNull().defaultNow(),
  resolvedAt: ts("resolved_at"),
});

/**
 * Resposta de quem ouve a um bilhete já liberado (T78): só o texto e a hora. Sem nome, sem ouvinte,
 * sem IP. Só o link de edição a lê; nunca vai para a página pública.
 */
export const replies = pgTable(
  "replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("replies_track_idx").on(t.trackId),
    check("replies_body_length", sql`char_length(${t.body}) between 1 and 600`),
  ],
);

export const instanceSettings = pgTable("instance_settings", {
  key: text("key").primaryKey(), // ex.: "vapid"
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type Playlist = typeof playlists.$inferSelect;
export type User = typeof users.$inferSelect;
export type AuthIdentity = typeof authIdentities.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type EmailToken = typeof emailTokens.$inferSelect;
export type Invite = typeof invites.$inferSelect;
export type Track = typeof tracks.$inferSelect;
export type TrackNote = typeof trackNotes.$inferSelect;
export type TrackText = typeof trackTexts.$inferSelect;
export type Listener = typeof listeners.$inferSelect;
export type Reply = typeof replies.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
