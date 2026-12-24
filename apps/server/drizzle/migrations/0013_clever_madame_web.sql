CREATE TYPE "public"."landmark_type" AS ENUM('nursery', 'meeting_point', 'school', 'office', 'storage', 'water_source', 'other');--> statement-breakpoint
CREATE TABLE "patrol" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"client_id" text NOT NULL,
	"project_id" integer NOT NULL,
	"site_id" integer,
	"created_by_id" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"duration_seconds" integer DEFAULT 0 NOT NULL,
	"distance_meters" double precision DEFAULT 0 NOT NULL,
	"point_count" integer DEFAULT 0 NOT NULL,
	"track" geometry(Geometry,4326),
	"track_points" jsonb,
	"notes" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "patrol_uid_unique" UNIQUE("uid"),
	CONSTRAINT "patrol_times_ordered" CHECK (ended_at >= started_at)
);
--> statement-breakpoint
CREATE TABLE "patrol_photo" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"patrol_id" integer NOT NULL,
	"client_id" text NOT NULL,
	"image" text NOT NULL,
	"note" text,
	"location" geometry(Geometry,4326),
	"taken_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "patrol_photo_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
CREATE TABLE "site_landmark" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"project_id" integer NOT NULL,
	"site_id" integer,
	"type" "landmark_type" NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"other_label" text,
	"location" geometry(Geometry,4326) NOT NULL,
	"image" text,
	"is_private" boolean DEFAULT true NOT NULL,
	"created_by_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "site_landmark_uid_unique" UNIQUE("uid"),
	CONSTRAINT "site_landmark_location_kind" CHECK (GeometryType(location) IN ('POINT', 'POLYGON'))
);
--> statement-breakpoint
ALTER TABLE "patrol" ADD CONSTRAINT "patrol_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patrol" ADD CONSTRAINT "patrol_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patrol" ADD CONSTRAINT "patrol_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patrol_photo" ADD CONSTRAINT "patrol_photo_patrol_id_patrol_id_fk" FOREIGN KEY ("patrol_id") REFERENCES "public"."patrol"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_landmark" ADD CONSTRAINT "site_landmark_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_landmark" ADD CONSTRAINT "site_landmark_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_landmark" ADD CONSTRAINT "site_landmark_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patrol_project_started_idx" ON "patrol" USING btree ("project_id","started_at");--> statement-breakpoint
CREATE INDEX "patrol_created_by_idx" ON "patrol" USING btree ("created_by_id");--> statement-breakpoint
CREATE UNIQUE INDEX "patrol_project_client_unique" ON "patrol" USING btree ("project_id","client_id");--> statement-breakpoint
CREATE INDEX "patrol_track_gist_idx" ON "patrol" USING gist ("track");--> statement-breakpoint
CREATE INDEX "patrol_photo_patrol_idx" ON "patrol_photo" USING btree ("patrol_id","taken_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patrol_photo_patrol_client_unique" ON "patrol_photo" USING btree ("patrol_id","client_id");--> statement-breakpoint
CREATE INDEX "site_landmark_project_active_idx" ON "site_landmark" USING btree ("project_id") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "site_landmark_site_idx" ON "site_landmark" USING btree ("site_id");--> statement-breakpoint
CREATE INDEX "site_landmark_location_gist_idx" ON "site_landmark" USING gist ("location");