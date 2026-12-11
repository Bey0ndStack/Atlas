# Deployment

**Status:** no production deployment exists. Production prerequisites below are not all implemented.

## Container

`Dockerfile` builds a Next.js standalone image (`runner` target, non-root `node` user, health check on
`/api/health`). Migrations are applied separately before rollout: `npm run db:migrate` with the
production `DATABASE_URL` (run as a one-off job).

## Required environment

`DATABASE_URL`, `APP_URL` (https), `AUTH_SECRET` (≥ 32 random chars), and `MAIL_TRANSPORT=smtp` with
`SMTP_HOST`, `MAIL_FROM` and (normally) `SMTP_USER`/`SMTP_PASSWORD`; `SMTP_PORT` defaults to 587 and STARTTLS is
required (465 uses implicit TLS). The development `outbox` transport is refused in production, so startup fails by
design without a real SMTP configuration. `/api/health` answers 503 with `reason: "configuration"` (details in the
server log) for an invalid environment and `reason: "database"` for an unreachable database.

## Before the first production deployment (tracked in the backlog)

- Redis-backed rate limiting if running more than one instance (M1)
- TLS-terminating proxy that sets `X-Forwarded-For`
- Managed PostgreSQL with automated backups and a tested restore (M9). The database needs the `vector`
  extension (pgvector ≥ 0.6; supported on Amazon RDS / Aurora PostgreSQL): run
  `CREATE EXTENSION IF NOT EXISTS vector;` as the master user before migration 0003 if the app role cannot.
- Knowledge base: the API host needs outbound HTTPS to the documentation allowlist (ADR-0016) for ingestion;
  run `npm run kb -- seed && npm run kb -- ingest` once per environment and after changing `ATLAS_EMBEDDINGS`.
- Monitoring and error reporting (M9); CSP (M9)

Infrastructure deployments of Atlas itself require explicit approval from BeyondStack owners.
