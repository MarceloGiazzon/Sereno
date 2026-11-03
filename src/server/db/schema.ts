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
export const playlistStatus = pgEnum("playlist_status", ["draft", "published", "removed"]);
export const linkStatus = pgEnum("link_status", ["unknown", "ok", "broken"]);
export const textKind = pgEnum("text_kind", ["lyrics", "translation", "chords"]);
export const reportReason = pgEnum("report_reason", ["copyright", "offensive", "spam", "other"]);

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
    publishedAt: ts("published_at"),
    removedAt: ts("removed_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("playlists_day_length", sql`${t.dayLengthSeconds} between 60 and 86400`),
    check("playlists_release_time", sql`${t.releaseTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check("playlists_epilogue", sql`char_length(${t.epilogue}) between 1 and 600`),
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

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playlistId: uuid("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    listenerId: uuid("listener_id").references(() => listeners.id, { onDelete: "cascade" }),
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
export type Track = typeof tracks.$inferSelect;
export type TrackNote = typeof trackNotes.$inferSelect;
export type TrackText = typeof trackTexts.$inferSelect;
export type Listener = typeof listeners.$inferSelect;
export type Reply = typeof replies.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
