ALTER TABLE "track_notes" ADD COLUMN "mode" text DEFAULT 'words' NOT NULL;--> statement-breakpoint
ALTER TABLE "track_notes" ADD COLUMN "groups" jsonb;