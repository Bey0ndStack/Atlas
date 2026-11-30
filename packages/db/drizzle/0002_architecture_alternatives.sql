CREATE TYPE "public"."alternative_set_status" AS ENUM('open', 'decided');--> statement-breakpoint
CREATE TYPE "public"."architecture_version_status" AS ENUM('proposed', 'selected', 'rejected', 'draft', 'approved', 'superseded');--> statement-breakpoint
CREATE TABLE "architecture_alternative_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"requirements_revision" integer NOT NULL,
	"priorities" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "alternative_set_status" DEFAULT 'open' NOT NULL,
	"agent_report" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "architecture_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"version" integer,
	"alternative_set_id" uuid,
	"rationale" text DEFAULT '' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "architecture_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"alternative_set_id" uuid,
	"parent_version" integer,
	"pattern" text,
	"label" text NOT NULL,
	"status" "architecture_version_status" NOT NULL,
	"source" text NOT NULL,
	"requirements_revision" integer NOT NULL,
	"ir" jsonb NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"findings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rank" integer,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decision_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"decision_id" uuid NOT NULL,
	"body" text NOT NULL,
	"author_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "approved_requirements_revision" integer;--> statement-breakpoint
ALTER TABLE "architecture_alternative_sets" ADD CONSTRAINT "architecture_alternative_sets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_alternative_sets" ADD CONSTRAINT "architecture_alternative_sets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_alternative_sets" ADD CONSTRAINT "architecture_alternative_sets_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_decisions" ADD CONSTRAINT "architecture_decisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_decisions" ADD CONSTRAINT "architecture_decisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_decisions" ADD CONSTRAINT "architecture_decisions_alternative_set_id_architecture_alternative_sets_id_fk" FOREIGN KEY ("alternative_set_id") REFERENCES "public"."architecture_alternative_sets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_decisions" ADD CONSTRAINT "architecture_decisions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_versions" ADD CONSTRAINT "architecture_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_versions" ADD CONSTRAINT "architecture_versions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_versions" ADD CONSTRAINT "architecture_versions_alternative_set_id_architecture_alternative_sets_id_fk" FOREIGN KEY ("alternative_set_id") REFERENCES "public"."architecture_alternative_sets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "architecture_versions" ADD CONSTRAINT "architecture_versions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_comments" ADD CONSTRAINT "decision_comments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_comments" ADD CONSTRAINT "decision_comments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_comments" ADD CONSTRAINT "decision_comments_decision_id_architecture_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."architecture_decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_comments" ADD CONSTRAINT "decision_comments_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alt_sets_project_created_idx" ON "architecture_alternative_sets" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "arch_decisions_project_created_idx" ON "architecture_decisions" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "arch_versions_project_version_uq" ON "architecture_versions" USING btree ("project_id","version");--> statement-breakpoint
CREATE INDEX "arch_versions_set_idx" ON "architecture_versions" USING btree ("alternative_set_id");--> statement-breakpoint
CREATE INDEX "decision_comments_decision_idx" ON "decision_comments" USING btree ("decision_id","created_at");