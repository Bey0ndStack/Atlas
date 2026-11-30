-- Rollback for 0002_architecture_alternatives (M3). Additive objects only. Back up first if data matters:
--   pg_dump -t architecture_alternative_sets -t architecture_versions -t architecture_decisions -t decision_comments "$DATABASE_URL"
BEGIN;
DROP TABLE IF EXISTS "decision_comments";
DROP TABLE IF EXISTS "architecture_decisions";
DROP TABLE IF EXISTS "architecture_versions";
DROP TABLE IF EXISTS "architecture_alternative_sets";
DROP TYPE IF EXISTS "architecture_version_status";
DROP TYPE IF EXISTS "alternative_set_status";
ALTER TABLE "projects" DROP COLUMN IF EXISTS "approved_requirements_revision";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM drizzle.__drizzle_migrations);
COMMIT;
