# System Architecture

Atlas is a **Next.js + NestJS hybrid** in an npm-workspaces monorepo ([ADR-0012](adr/0012-nextjs-nestjs-hybrid.md),
amending the modular-monolith [ADR-0001](adr/0001-modular-monolith-nextjs.md)). One PostgreSQL database, one schema
and migration history, shared by every app. Terraform tooling runs in an isolated runner
([ADR-0008](adr/0008-isolated-terraform-runner.md)). Migration progress: [MIGRATION.md](MIGRATION.md).

## Repository layout

```
apps/web/            Next.js App Router — product UI, auth flows, workspaces, projects (working features)
  src/app/           routes, layouts, server actions (thin: parse → service → map errors)
  src/components/    design system (ui/), workspace shell, brand
  src/lib/           isomorphic helpers (no secrets)
  src/server/        web server services: auth, tenancy, projects, billing, audit, mail, db client
apps/api/            NestJS — new backend domains (AI orchestration, requirements, architecture, validation,
                     generation, runner jobs, knowledge, integrations, billing webhooks)   [migration step 2+]
packages/db/         Drizzle schema, SQL migrations (drizzle/), shared queries, migrate + seed scripts
packages/domain/     pure domain: Requirements IR, Architecture IR, catalog, validator (no I/O)
scripts/github/      backlog → GitHub bootstrap, roadmap generator
```

Rules:

- **UI never queries the database.** ESLint blocks importing the DB client outside `apps/web/src/server/**`.
- **Every tenant-scoped call starts with an access check** (`requireAccess` in web; the equivalent guard in the
  API uses the same shared membership query). See [SECURITY.md §3](SECURITY.md#3-multi-tenant-isolation).
- **`packages/domain` is pure**: no database, network or framework imports, so the IRs, validator and the
  Terraform generator are deterministic and testable in isolation.
- **One schema, one migration history** in `packages/db`; both apps build against it.
- Server Actions rely on Next.js's Origin check for CSRF; the API requires a matching `Origin` on unsafe methods.

## Planned domains (not yet implemented)

| Domain                                            | Milestone | Placement                                                                                          |
| ------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------- |
| AI orchestration (LLM abstraction, conversations) | M2        | `apps/api/src/ai/` — multi-provider, multi-agent (ADR-0013)                                        |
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
