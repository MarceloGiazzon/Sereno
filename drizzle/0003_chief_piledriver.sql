ALTER TABLE "playlists" ADD COLUMN "epilogue" text;--> statement-breakpoint
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_epilogue" CHECK (char_length("playlists"."epilogue") between 1 and 600);