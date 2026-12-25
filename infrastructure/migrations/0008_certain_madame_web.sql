ALTER TABLE "games" DROP CONSTRAINT "games_opponent_type_check";--> statement-breakpoint
ALTER TABLE "games" DROP CONSTRAINT "games_status_check";--> statement-breakpoint
ALTER TABLE "games" DROP CONSTRAINT "games_result_reason_check";--> statement-breakpoint
-- A analise passa a ser por jogador (ADR-052): as existentes sao de quem criou a partida.
ALTER TABLE "game_analyses" ADD COLUMN "player_id" uuid;--> statement-breakpoint
UPDATE "game_analyses" SET "player_id" = "games"."player_id" FROM "games" WHERE "games"."id" = "game_analyses"."game_id";--> statement-breakpoint
ALTER TABLE "game_analyses" ALTER COLUMN "player_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "game_analyses" DROP CONSTRAINT "game_analyses_pkey";--> statement-breakpoint
ALTER TABLE "game_analyses" ADD CONSTRAINT "game_analyses_game_id_player_id_pk" PRIMARY KEY("game_id","player_id");--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "opponent_id" uuid;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "invite_code" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "draw_offered_by" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "rematch_game_id" uuid;--> statement-breakpoint
ALTER TABLE "game_analyses" ADD CONSTRAINT "game_analyses_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_opponent_id_players_id_fk" FOREIGN KEY ("opponent_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_rematch_game_id_games_id_fk" FOREIGN KEY ("rematch_game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "games_opponent_id_idx" ON "games" USING btree ("opponent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "games_invite_code_idx" ON "games" USING btree ("invite_code");--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_draw_offered_by_check" CHECK ("games"."draw_offered_by" in ('w', 'b'));--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_opponent_type_check" CHECK ("games"."opponent_type" in ('human', 'engine', 'online'));--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_status_check" CHECK ("games"."status" in ('waiting', 'in_progress', 'finished', 'abandoned'));--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_result_reason_check" CHECK ("games"."result_reason" in ('checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition', 'fifty_move_rule', 'timeout', 'resignation', 'agreement', 'abandonment'));