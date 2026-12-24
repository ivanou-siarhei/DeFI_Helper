CREATE TABLE "alert_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lot" uuid NOT NULL,
	"userId" text NOT NULL,
	"level" integer NOT NULL,
	"activation" integer DEFAULT 1 NOT NULL,
	"price" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"state" text NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"next" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_events_lot_level_activation_unique" UNIQUE("lot","level","activation")
);
--> statement-breakpoint
CREATE TABLE "telegram_links" (
	"userId" text PRIMARY KEY NOT NULL,
	"hash" text,
	"expires" timestamp with time zone,
	"chat" text,
	"enabled" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "telegram_links_hash_unique" UNIQUE("hash"),
	CONSTRAINT "telegram_links_chat_unique" UNIQUE("chat")
);
--> statement-breakpoint
CREATE TABLE "gm_watches" (
	"lot" uuid PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"price" text NOT NULL,
	"asOf" timestamp with time zone NOT NULL,
	"states" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert_events" ADD CONSTRAINT "alert_events_lot_gm_lots_id_fk" FOREIGN KEY ("lot") REFERENCES "public"."gm_lots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_events" ADD CONSTRAINT "alert_events_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_watches" ADD CONSTRAINT "gm_watches_lot_gm_lots_id_fk" FOREIGN KEY ("lot") REFERENCES "public"."gm_lots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gm_watches" ADD CONSTRAINT "gm_watches_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;