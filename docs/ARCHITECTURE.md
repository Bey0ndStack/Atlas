# System Architecture

Atlas is a **modular monolith**: one Next.js (App Router) application with strict internal module
boundaries, one PostgreSQL database, and — from Milestone 6 — an isolated runner for Terraform tooling.
No microservices until a real scaling or isolation need appears ([ADR-0001](adr/0001-modular-monolith-nextjs.md)).

## Layers

```
src/app/            Routes, layouts, server actions (thin: parse FormData → call a service → map errors)
src/components/     UI: design-system primitives (ui/), workspace shell (workspace/), brand
src/lib/            Isomorphic helpers (no server secrets): slug, formatting, lifecycle, form state
src/server/         Server-only application services — the only code that touches the database
  auth/             crypto, sessions, auth service, cookie helpers (current.ts)
  tenancy/          requireAccess() — the single tenant gate; RBAC permission matrix
  projects/         tenant-scoped project service
  billing/          plan definitions, entitlements, usage events
  audit/            append-only activity events
  mail/             mail transport abstraction
  db/               Drizzle schema + pooled client
src/domain/         Pure domain logic, no I/O: Requirements IR, Architecture IR, catalog, validator
drizzle/            Committed SQL migrations
```

Rules:

- **UI never queries the database.** ESLint blocks importing the DB client outside `src/server/**`.
- **Every tenant-scoped service call starts with `requireAccess(actor, orgSlug, action)`** and every
  query filters by the resolved `organizationId`. See [SECURITY.md §3](SECURITY.md#3-multi-tenant-isolation).
- **`src/domain` is pure.** It has no database, network or framework imports, so the IRs, validator and
  (later) the Terraform generator are deterministic and testable in isolation.
- Server actions rely on Next.js's built-in Origin check for CSRF protection; they re-authenticate on every call.

## Planned domains (not yet implemented)

| Domain                                            | Milestone | Placement                                                                                          |
| ------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------- |
| AI orchestration (LLM abstraction, conversations) | M2        | `src/server/ai/` — server-only, provider-agnostic                                                  |
| Requirements persistence                          | M2        | `src/server/requirements/` + `src/domain/ir`                                                       |
| Architecture reasoning, versions, approvals       | M3        | `src/server/architecture/`                                                                         |
| Visual designer                                   | M4        | `src/components/designer/` (React Flow), IR patches via server actions                             |
| Rules engine, knowledge retrieval (pgvector)      | M5        | `src/domain/rules/`, `src/server/knowledge/`                                                       |
| Terraform generation                              | M6        | `src/domain/terraform/` (pure, deterministic)                                                      |
| Terraform runner                                  | M6        | separate container behind a `Runner` interface ([ADR-0008](adr/0008-isolated-terraform-runner.md)) |
| Background jobs                                   | M5/M6     | Postgres-backed job queue first; Redis only if needed                                              |
| Git integrations                                  | M7        | `src/server/integrations/`                                                                         |

## Request flow (today)

```
Browser ─▶ middleware (cookie present?) ─▶ Server Component / Server Action
             │                               │
             │                               ├─ getCurrentUser(): session hash lookup (Postgres)
             │                               ├─ requireAccess(): membership + role check
             │                               └─ service: tenant-filtered queries, activity log
             └─ no cookie → /login?next=…
```

## Data flow (target)

```
User text ─▶ LLM extraction (structured, schema-validated) ─▶ Requirements IR (revisioned)
         ─▶ pattern selection + AI parameterization ─▶ Architecture IR alternatives (proposed)
         ─▶ user approval / canvas edits ─▶ Architecture IR vN (approved)
         ─▶ deterministic validator + rules ─▶ findings
         ─▶ template-based generator ─▶ Terraform files ─▶ isolated runner (fmt/validate/TFLint/Checkov)
         ─▶ ZIP / pull request
```

The LLM never writes HCL and never sets a value to `specified` or `approved`.

## Technology

| Concern          | Choice                                                                    | Notes                                                    |
| ---------------- | ------------------------------------------------------------------------- | -------------------------------------------------------- |
| Framework        | Next.js 15, React 19, TypeScript strict                                   | Matches org convention (Bey0ndStack/makka)               |
| Styling          | Tailwind CSS 4, hand-vendored shadcn-style primitives, BeyondStack tokens | Instrument Sans + JetBrains Mono                         |
| Database         | PostgreSQL 16/17                                                          | pgvector image in compose for M5                         |
| ORM / migrations | Drizzle ORM + drizzle-kit (SQL migrations committed)                      | [ADR-0002](adr/0002-drizzle-orm.md)                      |
| Validation       | Zod 4                                                                     | Inputs, env, IR schemas                                  |
| Auth             | Custom server-side sessions                                               | [ADR-0004](adr/0004-server-side-session-auth.md)         |
| Tests            | Vitest (unit + integration), Playwright (E2E)                             |                                                          |
| CI               | GitHub Actions                                                            | lint, typecheck, format, unit, build, integration, audit |
