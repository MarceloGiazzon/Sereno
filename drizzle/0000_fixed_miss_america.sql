CREATE TYPE "public"."calendar_mode" AS ENUM('fixed', 'per_listener');--> statement-breakpoint
CREATE TYPE "public"."link_status" AS ENUM('unknown', 'ok', 'broken');--> statement-breakpoint
CREATE TYPE "public"."playlist_status" AS ENUM('draft', 'published', 'removed');--> statement-breakpoint
CREATE TYPE "public"."report_reason" AS ENUM('copyright', 'offensive', 'spam', 'other');--> statement-breakpoint
CREATE TYPE "public"."text_kind" AS ENUM('lyrics', 'translation', 'chords');--> statement-breakpoint
CREATE TABLE "instance_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listeners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"playlist_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listeners_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "playlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"edit_token_hash" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"description" text,
	"creator_name" text,
	"timezone" text DEFAULT 'America/Sao_Paulo' NOT NULL,
	"release_time" text DEFAULT '08:00' NOT NULL,
	"start_date" date NOT NULL,
	"calendar_mode" "calendar_mode" DEFAULT 'fixed' NOT NULL,
	"day_length_seconds" integer DEFAULT 86400 NOT NULL,
	"status" "playlist_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "playlists_slug_unique" UNIQUE("slug"),
	CONSTRAINT "playlists_edit_token_hash_unique" UNIQUE("edit_token_hash"),
	CONSTRAINT "playlists_day_length" CHECK ("playlists"."day_length_seconds" between 60 and 86400),
	CONSTRAINT "playlists_release_time" CHECK ("playlists"."release_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"playlist_id" uuid NOT NULL,
	"listener_id" uuid,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"last_notified_position" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"playlist_id" uuid NOT NULL,
	"reason" "report_reason" NOT NULL,
	"details" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "track_notes" (
	"track_id" uuid PRIMARY KEY NOT NULL,
	"body" text NOT NULL,
	"tokens" jsonb NOT NULL,
	"initial_order" jsonb NOT NULL,
	"settle_order" jsonb NOT NULL,
	"token_ids" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "track_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"track_id" uuid NOT NULL,
	"kind" text_kind NOT NULL,
	"lang" text NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"playlist_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"artist" text DEFAULT '' NOT NULL,
	"cover_url" text,
	"youtube_id" text,
	"youtube_start" integer DEFAULT 0 NOT NULL,
	"youtube_music" boolean DEFAULT false NOT NULL,
	"spotify_id" text,
	"link_status" "link_status" DEFAULT 'unknown' NOT NULL,
	"link_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tracks_has_link" CHECK ("tracks"."youtube_id" is not null or "tracks"."spotify_id" is not null),
	CONSTRAINT "tracks_position_positive" CHECK ("tracks"."position" >= 1)
);
--> statement-breakpoint
ALTER TABLE "listeners" ADD CONSTRAINT "listeners_playlist_id_playlists_id_fk" FOREIGN KEY ("playlist_id") REFERENCES "public"."playlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_playlist_id_playlists_id_fk" FOREIGN KEY ("playlist_id") REFERENCES "public"."playlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_listener_id_listeners_id_fk" FOREIGN KEY ("listener_id") REFERENCES "public"."listeners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_playlist_id_playlists_id_fk" FOREIGN KEY ("playlist_id") REFERENCES "public"."playlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_notes" ADD CONSTRAINT "track_notes_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_texts" ADD CONSTRAINT "track_texts_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_playlist_id_playlists_id_fk" FOREIGN KEY ("playlist_id") REFERENCES "public"."playlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listeners_playlist_idx" ON "listeners" USING btree ("playlist_id");--> statement-breakpoint
CREATE INDEX "push_playlist_idx" ON "push_subscriptions" USING btree ("playlist_id");--> statement-breakpoint
CREATE UNIQUE INDEX "track_texts_track_kind_uq" ON "track_texts" USING btree ("track_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "tracks_playlist_position_uq" ON "tracks" USING btree ("playlist_id","position");