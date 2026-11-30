# Implementation Status

_Last updated: 2026-11-30 · session 4 (Next.js + NestJS hybrid, multi-agent AI, requirements engine)._
Update this file in every PR that changes behavior. It is the hand-off document for the next session: read it,
then [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) (what "done" means), [MIGRATION.md](MIGRATION.md) and
[ROADMAP.md](ROADMAP.md).

## Where things stand

- **V1 definition:** [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) — the full product (teams, billing, RAG, Git, plan, cost),
  AWS + Terraform only. Current totals: 15 ✅ · 21 🟡 · the rest ❌.
- **Architecture:** Next.js web + NestJS API in an npm-workspaces monorepo ([ADR-0012](adr/0012-nextjs-nestjs-hybrid.md)),
  multi-provider multi-agent AI ([ADR-0013](adr/0013-multi-provider-multi-agent-ai.md)). Migration steps 1–4 done,
  each with regression evidence and a rehearsed rollback ([MIGRATION.md](MIGRATION.md)).
- **Design and brand are unchanged** from sessions 2–3: monochrome tokens (ADR-0010), official Atlas eye logo with
  Recursive Casual wordmark (ADR-0011).

## Repository & GitHub

| Item                                                  | Status                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| GitHub organization                                   | **`Bey0ndStack`** (zero). `BeyondStack` does not resolve.                                                                |
| Repository `Bey0ndStack/beyondstack-atlas`            | **Not created yet** — the build sessions cannot create repos or push to the org.                                         |
| Milestones M0–M9, 16 labels, 82 issues (30 delivered) | Defined in `.github/backlog/backlog.mjs`; apply with `npm run github:bootstrap -- --repo Bey0ndStack/beyondstack-atlas`. |

```bash
gh repo create Bey0ndStack/beyondstack-atlas --private --source . --push
node scripts/github/bootstrap.mjs --repo Bey0ndStack/beyondstack-atlas
```

## Layout

```
apps/web        Next.js — UI, auth flows, workspaces, projects, settings; proxies /api/v1 → API
apps/api        NestJS — guards (CSRF → session → tenant), AI providers/agents, requirements engine
packages/db     Drizzle schema, migrations 0000–0001, rollback SQL, shared identity queries, seed
packages/domain IR schemas, catalog, validator, requirements engine, permissions, plans (pure)
```

## Implemented and verified

| Capability                                                                                                                            | Where                                                                          | Verified by                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Auth: register, verify (POST), login, logout, reset, change password; DB sessions with hashed tokens                                  | `apps/web/src/server/auth`                                                     | integration + E2E                                                |
| Personal workspaces, RBAC matrix (shared web + API), tenant isolation (404 for non-members)                                           | `packages/domain/authz`, `apps/web/src/server/tenancy`, `apps/api/src/tenancy` | unit, integration (web + API), E2E, mutation checks              |
| Projects CRUD, archive/restore, history, dashboard, settings, plans/entitlements                                                      | `apps/web`                                                                     | integration + E2E                                                |
| NestJS API: health, `/me`, read-only projects, global CSRF/session/tenant guards; same cookie as web                                  | `apps/api`                                                                     | 8 API integration tests + live browser check through the proxy   |
| AI providers: Anthropic, OpenAI, Gemini, xAI (real HTTP adapters); key **and** model required; status endpoint                        | `apps/api/src/ai`                                                              | contract tests with mocked HTTP; **no live calls yet (no keys)** |
| Structured output with ≤2 repairs; role-based agents with fallback; independent architect panel                                       | `apps/api/src/ai`                                                              | unit                                                             |
| AI metering per provider, monthly allowance enforced before calling a model (402)                                                     | `apps/api/src/ai/usage.service.ts`                                             | integration                                                      |
| Requirements engine (M2): conversation, extraction, provenance rules, user decisions, ≤3 questions, immutable revisions, AI-run audit | `packages/domain/src/requirements`, `apps/api/src/requirements`                | 12 unit + 11 integration                                         |
| Requirements UI: chat + live IR with provenance badges, approve/reject/edit, works without AI; real stage progress                    | `apps/web/src/components/requirements`                                         | E2E-02 (fixture mode) + screenshots 1440/390                     |
| Architecture IR v0, catalog, deterministic validator (ARCH-000…009, SEC-001)                                                          | `packages/domain/src/ir`                                                       | unit                                                             |
| Monochrome design system, Atlas eye logo kit, OG/favicons                                                                             | `apps/web`                                                                     | screenshots                                                      |
| Docker targets `web`, `api`, `migrate`, `development`; compose with db, api, web; CI                                                  | root                                                                           | **not executed** (no Docker daemon; repo not on GitHub)          |

## Not implemented yet (V1 gaps, in recommended order)

1. **M3 Alternatives**: architecture versions table, pattern library, architect panel + reviewer prompts, explainable
   scoring, approve/reject alternatives (ALT-*, IR-03/04/05 for architecture).
2. **M4 Visual designer** (React Flow) synced to Architecture IR; draw.io import (VIS-*).
3. **M5 Rules engine + RAG** (pgvector, versioned sources, private org knowledge) (VAL-02..04, RAG-*).
4. **M6 Terraform generator, isolated runner, plan with temporary credentials, cost estimation** (TF-_, RUN-_, COST-*).
5. **M7 GitHub App + PRs** (GIT-_). 6. **M8 Teams/invitations, payment provider** (TEAM-_, BILL-03/05, ORG-01).
6. **M9 Ops**: Redis rate limiting, CSP, observability, backups/restore drill, security review (OPS-*).
7. Production mail transport, OAuth sign-in, session management UI (AUTH-05..07).

## Checks executed in session 4

| Check                                                                          | Result                                  |
| ------------------------------------------------------------------------------ | --------------------------------------- |
| Lint (web + API), typecheck (all workspaces), Prettier                         | ✅                                      |
| Unit: domain 35, web 15, API 73                                                | ✅ 123/123                              |
| Integration (PostgreSQL 16): web 18, API 19                                    | ✅ 37/37                                |
| E2E (Chrome): journey, cross-tenant 404, requirements E2E-02 (fixture API)     | ✅ 3/3                                  |
| `drizzle-kit check`; migrations hash for 0000 unchanged by the monorepo move   | ✅                                      |
| Production build: web (standalone, includes `@atlas/*`) + API (`dist/main.js`) | ✅                                      |
| Mutation checks: web tenant filter, API tenant guard                           | ✅ tests fail when the check is removed |
| Rollback rehearsals: step 2 (proxy off), step 4 (down migration on scratch DB) | ✅                                      |
| Live AI provider calls                                                         | ⏳ no keys configured                   |
| GitHub Actions, Docker images                                                  | ⏳ not run in this environment          |

## How to run

```bash
cp .env.example .env    # set AUTH_SECRET; optionally AI keys + models
npm ci && npm run db:migrate && npm run db:seed
npm run dev             # web :3000 (+ /api/v1 proxy) and API :4000
```

E2E with scripted AI responses: see [DEVELOPMENT.md](DEVELOPMENT.md#e2e-tests).

## Known issues / decisions to revisit

- `.npmrc` `legacy-peer-deps=true` (npm resolver crash with Vitest 4 peers).
- Root `.env` is loaded with `node --env-file-if-exists` (Next.js only reads `.env` from its own folder).
- The API does not slide session expiry (web does on every navigation); acceptable while the browser always
  goes through the web app.
- In-memory rate limiting in web only; API rate limiting arrives with the Redis store (OPS-02).
- Fixture AI mode is process-global and consumed in order; restart the API between E2E runs.
- Registration reveals duplicate emails (accepted, rate-limited).

## Next recommended issue

**M3 — "Architect panel and reviewer agents for alternatives"** (needs the "Persist architecture versions" and
"Architecture pattern library" issues first). In parallel, once keys exist: **"Live provider smoke tests"**.

## History

- Session 4: V1 acceptance matrix; ADR-0012/0013; monorepo; NestJS API; multi-provider AI; requirements engine.
- Session 3: official Atlas eye logo kit (ADR-0011); Recursive Casual wordmark.
- Session 2: monochrome redesign (ADR-0010).
- Session 1: foundation — auth, tenancy, projects, IR v0, CI, docs.
