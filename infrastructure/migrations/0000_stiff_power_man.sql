CREATE TABLE "game_moves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"ply" integer NOT NULL,
	"uci" text NOT NULL,
	"san" text NOT NULL,
	"fen_before" text NOT NULL,
	"fen_after" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_moves_ply_check" CHECK ("game_moves"."ply" > 0)
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"opponent_type" text NOT NULL,
	"player_color" text,
	"engine_name" text,
	"engine_elo" integer,
	"engine_level" text,
	"initial_fen" text NOT NULL,
	"current_fen" text NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"result" text,
	"result_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "games_opponent_type_check" CHECK ("games"."opponent_type" in ('human', 'engine')),
	CONSTRAINT "games_player_color_check" CHECK ("games"."player_color" in ('w', 'b')),
	CONSTRAINT "games_status_check" CHECK ("games"."status" in ('in_progress', 'finished', 'abandoned')),
	CONSTRAINT "games_result_check" CHECK ("games"."result" in ('1-0', '0-1', '1/2-1/2')),
	CONSTRAINT "games_result_reason_check" CHECK ("games"."result_reason" in ('checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition', 'fifty_move_rule'))
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_moves" ADD CONSTRAINT "game_moves_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_moves_game_id_ply_idx" ON "game_moves" USING btree ("game_id","ply");--> statement-breakpoint
CREATE INDEX "game_moves_game_id_idx" ON "game_moves" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "games_player_id_idx" ON "games" USING btree ("player_id");