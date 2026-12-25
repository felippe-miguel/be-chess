CREATE TABLE "player_avatars" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"mime" text NOT NULL,
	"data" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_progress" (
	"player_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"attempts" integer NOT NULL,
	"solved_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone NOT NULL,
	CONSTRAINT "study_progress_player_id_item_id_pk" PRIMARY KEY("player_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "import_names" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "board_theme" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "piece_set" text;--> statement-breakpoint
ALTER TABLE "player_avatars" ADD CONSTRAINT "player_avatars_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_progress" ADD CONSTRAINT "study_progress_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;