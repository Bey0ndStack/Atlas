-- Rollback for 0003_rules_and_knowledge (M5). Additive objects only. Back up first if data matters:
--   pg_dump -t rule_settings -t knowledge_sources -t knowledge_chunks -t ingestion_jobs "$DATABASE_URL"
-- The vector extension is left installed (other databases objects may use it).
BEGIN;
DROP TABLE IF EXISTS "ingestion_jobs";
DROP TABLE IF EXISTS "knowledge_chunks";
DROP TABLE IF EXISTS "knowledge_sources";
DROP TABLE IF EXISTS "rule_settings";
DROP TYPE IF EXISTS "ingestion_job_status";
DROP TYPE IF EXISTS "knowledge_source_status";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM drizzle.__drizzle_migrations);
COMMIT;
