ALTER TABLE "push_subscriptions" DROP CONSTRAINT "push_subscriptions_endpoint_unique";--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "locale" text DEFAULT 'pt-BR' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "push_playlist_endpoint_uq" ON "push_subscriptions" USING btree ("playlist_id","endpoint");