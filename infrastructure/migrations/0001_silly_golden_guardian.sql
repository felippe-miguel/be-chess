ALTER TABLE "games" DROP CONSTRAINT "games_result_reason_check";--> statement-breakpoint
ALTER TABLE "game_moves" ADD COLUMN "clock_remaining_ms" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "time_control_initial_ms" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "time_control_increment_ms" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "clock_white_ms" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "clock_black_ms" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "clock_running" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "clock_running_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_moves" ADD CONSTRAINT "game_moves_clock_remaining_ms_check" CHECK ("game_moves"."clock_remaining_ms" >= 0);--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_time_control_initial_ms_check" CHECK ("games"."time_control_initial_ms" > 0);--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_time_control_increment_ms_check" CHECK ("games"."time_control_increment_ms" >= 0);--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_clock_running_check" CHECK ("games"."clock_running" in ('w', 'b'));--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_result_reason_check" CHECK ("games"."result_reason" in ('checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition', 'fifty_move_rule', 'timeout'));