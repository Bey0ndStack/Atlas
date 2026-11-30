-- Rollback for migration 0001_requirements_engine (migration step 4). Additive tables only; nothing else
-- references them, so dropping them restores the step-3 schema. Back up first if any data should be kept:
--   pg_dump --table=requirements_messages --table=requirements_revisions --table=ai_runs "$DATABASE_URL" > req-backup.sql
-- Then run this file and remove the 0001 entry from drizzle.__drizzle_migrations.
BEGIN;
DROP TABLE IF EXISTS "ai_runs";
DROP TABLE IF EXISTS "requirements_revisions";
DROP TABLE IF EXISTS "requirements_messages";
DROP TYPE IF EXISTS "message_role";
DELETE FROM drizzle.__drizzle_migrations
 WHERE created_at = (SELECT max(created_at) FROM drizzle.__drizzle_migrations);
COMMIT;
