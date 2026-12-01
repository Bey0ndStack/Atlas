# ADR-0012: Next.js + NestJS hybrid in an npm-workspaces monorepo

**Status:** Accepted · 2026-11-30 · Amends [ADR-0001](0001-modular-monolith-nextjs.md)

## Context

V1 (see [V1_ACCEPTANCE.md](../V1_ACCEPTANCE.md)) adds long-running and integration-heavy domains: multi-agent AI
orchestration, RAG ingestion, Terraform runner jobs, GitHub App webhooks, payment webhooks, and background jobs.
BeyondStack approved a hybrid: keep Next.js for the product UI and the already-working server features, and
add a NestJS service for the new backend domains.

## Decision

- Repository becomes an npm-workspaces monorepo:
  - `apps/web` — the existing Next.js app (UI, auth flows, workspaces, projects). Behavior unchanged.
  - `apps/api` — NestJS (Node 22, TypeScript) for new domains: AI orchestration, requirements, architecture,
    validation, generation, runner jobs, knowledge, integrations, billing webhooks.
  - `packages/db` — Drizzle schema, migrations and shared queries (one schema, one migration history).
  - `packages/domain` — pure IR schemas, catalog, validator (no I/O).
- **Identity is shared, not duplicated:** the API authenticates the same `atlas_session` cookie by hashing it
  and looking it up with the same query as the web app (`packages/db`). Tenant access uses the same
  membership query and permission matrix. Non-members get 404 in both.
- **Routing:** the browser talks only to the web origin; Next.js rewrites `/api/v1/*` to the API. Same-origin
  cookies keep `SameSite=Lax`; the API additionally requires a matching `Origin` on unsafe methods (CSRF).
- **Migration is strangler-style:** existing features stay in web until a step explicitly moves one, with
  regression tests proving identical behavior and a documented rollback ([MIGRATION.md](../MIGRATION.md)).
- ADR-0001's boundary rules still apply inside each app.

## Consequences

- New domains get NestJS modules, DI, guards, and a natural home for queues/webhooks.
- Shared packages prevent drift in schema, IR and authorization.
  − Two deployables, two health checks; local dev runs both (`npm run dev` starts both).
  − Cross-app changes to `packages/*` must keep both apps' tests green (CI runs all workspaces).
