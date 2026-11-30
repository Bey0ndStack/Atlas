# Implementation Status

_Last updated: 2026-11-30 · session 6 (M3 closed; M4 visual architecture designer with draw.io import)._
Update this file in every PR that changes behavior. It is the hand-off document for the next session: read it,
then [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) (what "done" means), [MIGRATION.md](MIGRATION.md) and
[ROADMAP.md](ROADMAP.md).

## Where things stand

- **V1 definition:** [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) — the full product (teams, billing, RAG, Git, plan, cost),
  AWS + Terraform only. Current totals (89 criteria): 26 ✅ · 18 🟡 · 4 🔒 blocked by credentials · 41 ❌.
- **Architecture:** Next.js web + NestJS API in an npm-workspaces monorepo ([ADR-0012](adr/0012-nextjs-nestjs-hybrid.md)),
  multi-provider multi-agent AI ([ADR-0013](adr/0013-multi-provider-multi-agent-ai.md)). Migration steps 1–6 done,
  each with regression evidence and a rehearsed rollback ([MIGRATION.md](MIGRATION.md)).
- **Design and brand are unchanged** from sessions 2–3: monochrome tokens (ADR-0010), official Atlas eye logo with
  Recursive Casual wordmark (ADR-0011).

## Repository & GitHub

| Item                                                  | Status                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| GitHub organization                                   | **`Bey0ndStack`** (zero). `BeyondStack` does not resolve.                                                                |
| Repository `Bey0ndStack/beyondstack-atlas`            | **Not created yet** — the build sessions cannot create repos or push to the org.                                         |
| Milestones M0–M9, 16 labels, 83 issues (45 delivered) | Defined in `.github/backlog/backlog.mjs`; apply with `npm run github:bootstrap -- --repo Bey0ndStack/beyondstack-atlas`. |

```bash
gh repo create Bey0ndStack/beyondstack-atlas --private --source . --push
node scripts/github/bootstrap.mjs --repo Bey0ndStack/beyondstack-atlas
```

## Layout

```
apps/web        Next.js — UI, auth flows, workspaces, projects, designer, settings; proxies /api/v1 → API
apps/api        NestJS — guards (CSRF → session → tenant), AI providers/agents, requirements, architecture
packages/db     Drizzle schema, migrations 0000–0002, rollback SQL, shared identity queries, seed
packages/domain IR schemas, catalog, validator, requirements engine, patterns, scoring, cost, combine, edits/diff, draw.io import, permissions, plans (pure)
```

## Implemented and verified

| Capability                                                                                                                                                                                                                                                                                                                                                                          | Where                                                                             | Verified by                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Auth: register, verify (POST), login, logout, reset, change password; DB sessions with hashed tokens                                                                                                                                                                                                                                                                                | `apps/web/src/server/auth`                                                        | integration + E2E                                                    |
| Personal workspaces, RBAC matrix (shared web + API), tenant isolation (404 for non-members)                                                                                                                                                                                                                                                                                         | `packages/domain/authz`, `apps/web/src/server/tenancy`, `apps/api/src/tenancy`    | unit, integration (web + API), E2E, mutation checks                  |
| Projects CRUD, archive/restore, history, dashboard, settings, plans/entitlements                                                                                                                                                                                                                                                                                                    | `apps/web`                                                                        | integration + E2E                                                    |
| NestJS API: health, `/me`, read-only projects, global CSRF/session/tenant guards; same cookie as web                                                                                                                                                                                                                                                                                | `apps/api`                                                                        | 8 API integration tests + live browser check through the proxy       |
| AI providers: Anthropic, OpenAI, Gemini, xAI (real HTTP adapters); key **and** model required; status endpoint                                                                                                                                                                                                                                                                      | `apps/api/src/ai`                                                                 | contract tests with mocked HTTP; **no live calls yet (no keys)**     |
| Structured output with ≤2 repairs; role-based agents with fallback; independent architect panel                                                                                                                                                                                                                                                                                     | `apps/api/src/ai`                                                                 | unit                                                                 |
| AI metering per provider, monthly allowance enforced before calling a model (402)                                                                                                                                                                                                                                                                                                   | `apps/api/src/ai/usage.service.ts`                                                | integration                                                          |
| Requirements engine (M2): conversation, extraction, provenance rules, user decisions, ≤3 questions, immutable revisions, AI-run audit                                                                                                                                                                                                                                               | `packages/domain/src/requirements`, `apps/api/src/requirements`                   | 12 unit + 11 integration                                             |
| Requirements UI: chat + live IR with provenance badges, approve/reject/edit, works without AI; real stage progress                                                                                                                                                                                                                                                                  | `apps/web/src/components/requirements`                                            | E2E-02 (fixture mode) + screenshots 1440/390                         |
| Architecture IR v0, catalog, deterministic validator (ARCH-000…009, SEC-001)                                                                                                                                                                                                                                                                                                        | `packages/domain/src/ir`                                                          | unit                                                                 |
| Architecture alternatives (M3): pattern library (ECS Fargate, EC2 ASG, EKS only with high ops maturity), 9-dimension rule-based scoring with user weights, architect narrative + independent reviewer on another provider (rules fallback), immutable versions, typed edits, version diff, select/reject/reconsider, approve values, approve for Terraform, decision log + comments | `packages/domain/src/architecture`, `apps/api/src/architecture`                   | 19 unit + 8 integration (incl. 404 cross-tenant, viewer 403, CSRF)   |
| Architecture UI: project tabs, alternatives comparison, expandable score rules, priorities, reject-with-reason, values-only-you-provide form, approval, version history, decision log                                                                                                                                                                                               | `apps/web/src/components/architecture`                                            | E2E-03 (fixture mode) + screenshots 1440/390                         |
| M3 closure: rough IR-derived cost assumptions on every alternative (explicitly not a price), combining whole layers of two versions (refused with reasons when invalid), two independent architects + reviewer on a third provider with disagreements kept                                                                                                                          | `packages/domain/src/architecture/{cost,combine}.ts`, `apps/api/src/architecture` | domain unit + API integration (scripted providers) + E2E             |
| M4 visual designer: React Flow canvas (catalog nodes, VPC → AZ → subnet grouping, network boundaries, dependency highlight), palette drag-and-drop and click-to-add, typed connections, inspector (specified / approve / clear, placement, connections), notes, local undo/redo, save as new version, history / compare / restore, PNG/SVG export, stale-approval banner            | `apps/web/src/components/designer`, page `/w/[org]/projects/[project]/design`     | web unit (layout, draft) + `designer.spec.ts` + screenshots 1440/390 |
| draw.io import: plain and compressed XML, AWS shape mapping, AZ/CIDR/region labels, connectors only when unambiguous, unmapped items kept as review notes, ARCH-010 review gate, import summary                                                                                                                                                                                     | `packages/domain/src/import/drawio.ts`, `POST …/architecture/import`              | domain unit + API integration + E2E                                  |
| Monochrome design system, Atlas eye logo kit, OG/favicons                                                                                                                                                                                                                                                                                                                           | `apps/web`                                                                        | screenshots                                                          |
| Docker targets `web`, `api`, `migrate`, `development`; compose with db, api, web; CI                                                                                                                                                                                                                                                                                                | root                                                                              | **not executed** (no Docker daemon; repo not on GitHub)              |

## Not implemented yet (V1 gaps, in recommended order)

1. **M5 Rules engine + RAG** (pgvector, versioned sources, private org knowledge) (VAL-02..04, RAG-*).
2. **M6 Terraform generator, isolated runner, plan with temporary credentials, cost estimation** (TF-_, RUN-_, COST-*).
3. **M7 GitHub App + PRs** (GIT-*).
4. **M8 Teams/invitations, payment provider** (TEAM-*, BILL-03/05, ORG-01).
5. **M9 Ops**: Redis rate limiting, CSP, observability, backups/restore drill, security review (OPS-*).
6. Production mail transport, OAuth sign-in, session management UI (AUTH-05..07).
7. M2–M4 remainders: live AI smoke tests (needs keys), requirements-revision restore (IR-05), streaming (AI-10),
   comments on findings (TEAM-03).

## Checks executed in session 6

| Check                                                                                                                                                    | Result                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Prettier, lint, typecheck (all workspaces), production build (web + API)                                                                                 | ✅                                                                                                                   |
| Unit: domain 62, API 36, web 39 (unit + integration)                                                                                                     | ✅                                                                                                                   |
| Integration (PostgreSQL 16): API 34 (incl. 7 new: architect panel, combine, designer, import, authz)                                                     | ✅                                                                                                                   |
| E2E (Chrome): designer journey, account journey, cross-tenant 404, requirements → alternatives → canvas → approval                                       | ✅ 4/4                                                                                                               |
| Screenshots captured and inspected (1440 and 390): alternatives + combine, designer, selection, history/compare, import summary, empty state, focus ring | ✅ fixed: z-order of nodes/edges, handle reachability, fit-to-view, page height from sr-only labels, combine refresh |
| Horizontal overflow at 390 px (designer, alternatives, imported design)                                                                                  | ✅ 0 px                                                                                                              |
| Live AI provider calls                                                                                                                                   | 🔒 no keys configured (scripted providers only)                                                                      |
| GitHub Actions, Docker images                                                                                                                            | ⏳ not run in this environment                                                                                       |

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
- Fixture AI mode is process-global and consumed in order (analyst, analyst, architect); restart the API between E2E runs.
- The designer is single-user: concurrent saves are serialized (409 + reload), not merged in real time.
- Mobile: the canvas works for viewing, selecting and click-to-add; drag-and-drop editing is desktop-first.
- Registration reveals duplicate emails (accepted, rate-limited).

## Next recommended issue

**M5 — "Rules engine with rule metadata"**, then the security / network / availability rules (VAL-02) on the
same deterministic validator, followed by RAG (pgvector). In parallel, once keys exist: **"Live provider smoke
tests"**.

## History

- Session 6: M3 closed (cost assumptions, combine, independent architects); M4 designer + draw.io import (ADR-0014).
- Session 5: M3 alternatives slice (migration 0002, architecture API + UI, E2E-03 partial).
- Session 4: V1 acceptance matrix; ADR-0012/0013; monorepo; NestJS API; multi-provider AI; requirements engine.
- Session 3: official Atlas eye logo kit (ADR-0011); Recursive Casual wordmark.
- Session 2: monochrome redesign (ADR-0010).
- Session 1: foundation — auth, tenancy, projects, IR v0, CI, docs.
