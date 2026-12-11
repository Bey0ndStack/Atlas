# Deployment

**Status:** a single-instance AWS deployment is defined in `infra/` ([ADR-0020](adr/0020-single-instance-aws-deployment.md)) and
**has not been applied to any account yet**. Step-by-step instructions, costs and operations are in
[`infra/README.md`](../infra/README.md). Infrastructure deployments of Atlas itself require explicit approval from
BeyondStack owners.

## Images

`Dockerfile` has one target per deployable: `web` (Next.js standalone), `api` (NestJS) and `migrate` (a one-off job that
runs `npm run db:migrate`). The web and API images run as the non-root `node` user and have health checks
(`/api/health`, `/api/v1/health`). Migrations are applied before the new application containers start.

## Required environment

`DATABASE_URL`, `APP_URL` (https), `AUTH_SECRET` (≥ 32 random chars), and `MAIL_TRANSPORT=smtp` with
`SMTP_HOST`, `MAIL_FROM` and (normally) `SMTP_USER`/`SMTP_PASSWORD` (on AWS the deploy can derive the Amazon SES password from
`SMTP_SECRET_ACCESS_KEY`, see `infra/README.md`); `SMTP_PORT` defaults to 587 and STARTTLS is required (465 uses implicit TLS). The development `outbox` transport is refused in production, so startup fails by
design without a real SMTP configuration. `/api/health` answers 503 with `reason: "configuration"` (details in the
server log) for an invalid environment and `reason: "database"` for an unreachable database. AI providers are
configured with the variables in `.env.example`; the API refuses `ATLAS_AI_FIXTURES` in production.

## Before relying on a deployment (tracked in the backlog)

- Redis-backed rate limiting if running more than one instance (M1); the single-instance setup does not need it.
- A TLS-terminating proxy that sets `X-Forwarded-For` (Caddy does this in `infra/deploy/Caddyfile`).
- Managed PostgreSQL with automated backups and a tested restore (M9). The single-instance setup runs PostgreSQL in a
  container with nightly dumps to S3; the restore script exists but has not been exercised on a real deployment.
  The database needs the `vector` extension (pgvector ≥ 0.6; the `pgvector/pgvector` image has it, and Amazon RDS /
  Aurora PostgreSQL support it): run `CREATE EXTENSION IF NOT EXISTS vector;` as the master user before migration
  0003 if the app role cannot.
- Knowledge base: the API host needs outbound HTTPS to the documentation allowlist (ADR-0016) for ingestion;
  run `npm run kb -- seed && npm run kb -- ingest` once per environment and after changing `ATLAS_EMBEDDINGS`
  (on the instance: `/opt/atlas/bin/kb.sh seed` then `ingest`).
- Monitoring and error reporting (M9); CSP (M9)
