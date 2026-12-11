CREATE TYPE "public"."join_domain_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."member_join_source" AS ENUM('invite', 'link', 'domain');--> statement-breakpoint
CREATE TABLE "project_join_domain" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"project_id" integer NOT NULL,
	"domain" text NOT NULL,
	"status" "join_domain_status" DEFAULT 'pending' NOT NULL,
	"requested_by_id" integer,
	"reviewed_by_id" integer,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "project_join_domain_uid_unique" UNIQUE("uid"),
	CONSTRAINT "project_join_domain_lowercase" CHECK (domain = lower(domain)),
	CONSTRAINT "project_join_domain_reviewed_at" CHECK (status = 'pending' OR reviewed_at IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "project_member" ADD COLUMN "join_source" "member_join_source";--> statement-breakpoint
ALTER TABLE "project_join_domain" ADD CONSTRAINT "project_join_domain_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_join_domain" ADD CONSTRAINT "project_join_domain_requested_by_id_user_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_join_domain" ADD CONSTRAINT "project_join_domain_reviewed_by_id_user_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_join_domain_live_unique" ON "project_join_domain" USING btree ("domain") WHERE deleted_at IS NULL AND status IN ('pending', 'approved');--> statement-breakpoint
CREATE INDEX "project_join_domain_project_idx" ON "project_join_domain" USING btree ("project_id") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "project_join_domain_status_idx" ON "project_join_domain" USING btree ("status") WHERE deleted_at IS NULL;