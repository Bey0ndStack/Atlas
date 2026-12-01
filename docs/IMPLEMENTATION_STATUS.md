# Implementation Status

_Last updated: 2026-12-01 · session 8 (M5.1 stabilization; repository published, first GitHub Actions runs, E2E job and Dependabot policy in review)._
Update this file in every PR that changes behavior. It is the hand-off document for the next session: read it,
then [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) (what "done" means), [MIGRATION.md](MIGRATION.md) and
[ROADMAP.md](ROADMAP.md).

## Where things stand

- **V1 definition:** [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) — the full product (teams, billing, RAG, Git, plan, cost),
  AWS + Terraform only. Current totals (99 criteria): 38 PASS · 21 PARTIAL · 7 BLOCKED by credentials or network · 33 NOT BUILT.
  CI: every job is green on `main` at `5ef68ac`, including the five Playwright journeys. See [CI status](#ci-status).
- **Where the real workflow stops:** at an approved, finding-free architecture version. Terraform generation,
  Terraform validation, plan, AWS pricing and GitHub delivery are not implemented, and the product now says so
  (M5.1). M6 has not started.
- **Architecture:** Next.js web + NestJS API in an npm-workspaces monorepo ([ADR-0012](adr/0012-nextjs-nestjs-hybrid.md)),
  multi-provider multi-agent AI ([ADR-0013](adr/0013-multi-provider-multi-agent-ai.md)). Migration steps 1–8 done,
  each with regression evidence and a rehearsed rollback ([MIGRATION.md](MIGRATION.md)).
- **Design and brand (session 8): Contour identity** ([ADR-0018](adr/0018-contour-identity.md)) — new contour-line
  "A" mark, Schibsted Grotesk, warm graphite palette with one lime accent; replaces the eye logo (ADR-0011) and
  the monochrome palette (ADR-0010). AWS Architecture Icons and Lucide stay (ADR-0017). Brand guide:
  [docs/brand/CONTOUR.md](brand/CONTOUR.md); screenshots: `docs/screenshots/contour/`. Screenshots in
  `docs/screenshots/m5*` predate it.

## Repository & GitHub

| Item                                                                   | Status                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub organization                                                    | **`Bey0ndStack`** (zero). `BeyondStack` does not resolve.                                                                                                                                                                                                                                                                                                                  |
| Repository [`Bey0ndStack/Atlas`](https://github.com/Bey0ndStack/Atlas) | **Published, private** (2026-12-01). Full history pushed (24 commits to `ea79bff`). The Claude GitHub App has access to this repository.                                                                                                                                                                                                                                   |
| Milestones M0–M9, 16 labels, 97 issues (54 delivered)                  | Applied with `node scripts/github/bootstrap.mjs --repo Bey0ndStack/Atlas` (idempotent). Five `Upgrade:` issues #106–#110 added for major dependency upgrades.                                                                                                                                                                                                              |
| Pull requests                                                          | Merged: #105 E2E job (`5ef68ac`), #111 Dependabot policy (`0a77314`), this docs PR. Work goes through feature branches and PRs; nothing is pushed directly to `main`. **No branch protection:** GitHub offers it for private repositories only on paid plans (API: HTTP 403), so required checks and reviews are not enforced; merges are gated by convention on green CI. |

```bash
git clone https://github.com/Bey0ndStack/Atlas.git atlas
node scripts/github/bootstrap.mjs --dry-run --repo Bey0ndStack/Atlas
```

## Layout

```
apps/web        Next.js — UI, auth flows, workspaces, projects, designer, settings; proxies /api/v1 → API
apps/api        NestJS — guards (CSRF → session → tenant), AI providers/agents, requirements, architecture, rules, knowledge (+ worker, `kb` CLI)
packages/db     Drizzle schema, migrations 0000–0003 (0003 needs pgvector), rollback SQL, shared identity queries, seed
packages/domain IR schemas, catalog, rule registry + validator, requirements engine, patterns, scoring, cost, combine, edits/diff, draw.io import, knowledge (chunking, local embedder, injection flags, citation checks), permissions, plans (pure)
```

## Implemented and verified

| Capability                                                                                                                                                                                                                                                                                                                                                                                           | Where                                                                                                                                            | Verified by                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth: register, verify (POST), login, logout, reset, change password; DB sessions with hashed tokens                                                                                                                                                                                                                                                                                                 | `apps/web/src/server/auth`                                                                                                                       | integration + E2E                                                                                                                                         |
| Personal workspaces, RBAC matrix (shared web + API), tenant isolation (404 for non-members)                                                                                                                                                                                                                                                                                                          | `packages/domain/authz`, `apps/web/src/server/tenancy`, `apps/api/src/tenancy`                                                                   | unit, integration (web + API), E2E, mutation checks                                                                                                       |
| Projects CRUD, archive/restore, history, dashboard, settings, plans/entitlements                                                                                                                                                                                                                                                                                                                     | `apps/web`                                                                                                                                       | integration + E2E                                                                                                                                         |
| NestJS API: health, `/me`, read-only projects, global CSRF/session/tenant guards; same cookie as web                                                                                                                                                                                                                                                                                                 | `apps/api`                                                                                                                                       | 8 API integration tests + live browser check through the proxy                                                                                            |
| AI providers: Anthropic, OpenAI, Gemini, xAI (real HTTP adapters); key **and** model required; status endpoint                                                                                                                                                                                                                                                                                       | `apps/api/src/ai`                                                                                                                                | contract tests with mocked HTTP; **no live calls yet (no keys)**                                                                                          |
| Structured output with ≤2 repairs; role-based agents with fallback; independent architect panel                                                                                                                                                                                                                                                                                                      | `apps/api/src/ai`                                                                                                                                | unit                                                                                                                                                      |
| AI metering per provider, monthly allowance enforced before calling a model (402)                                                                                                                                                                                                                                                                                                                    | `apps/api/src/ai/usage.service.ts`                                                                                                               | integration                                                                                                                                               |
| Requirements engine (M2): conversation, extraction, provenance rules, user decisions, ≤3 questions, immutable revisions, AI-run audit                                                                                                                                                                                                                                                                | `packages/domain/src/requirements`, `apps/api/src/requirements`                                                                                  | 12 unit + 11 integration                                                                                                                                  |
| Requirements UI: chat + live IR with provenance badges, approve/reject/edit, works without AI; real stage progress                                                                                                                                                                                                                                                                                   | `apps/web/src/components/requirements`                                                                                                           | E2E-02 (fixture mode) + screenshots 1440/390                                                                                                              |
| Architecture IR v0, catalog, deterministic validator (ARCH-000…010, SEC-001)                                                                                                                                                                                                                                                                                                                         | `packages/domain/src/ir`                                                                                                                         | unit                                                                                                                                                      |
| Architecture alternatives (M3): pattern library (ECS Fargate, EC2 ASG, EKS only with high ops maturity), 9-dimension rule-based scoring with user weights, architect narrative + independent reviewer on another provider (rules fallback), immutable versions, typed edits, version diff, select/reject/reconsider, approve values, approve for Terraform, decision log + comments                  | `packages/domain/src/architecture`, `apps/api/src/architecture`                                                                                  | 19 unit + 8 integration (incl. 404 cross-tenant, viewer 403, CSRF)                                                                                        |
| Architecture UI: project tabs, alternatives comparison, expandable score rules, priorities, reject-with-reason, values-only-you-provide form, approval, version history, decision log                                                                                                                                                                                                                | `apps/web/src/components/architecture`                                                                                                           | E2E-03 (fixture mode) + screenshots 1440/390                                                                                                              |
| M3 closure: rough IR-derived cost assumptions on every alternative (explicitly not a price), combining whole layers of two versions (refused with reasons when invalid), two independent architects + reviewer on a third provider with disagreements kept                                                                                                                                           | `packages/domain/src/architecture/{cost,combine}.ts`, `apps/api/src/architecture`                                                                | domain unit + API integration (scripted providers) + E2E                                                                                                  |
| M4 visual designer: React Flow canvas (catalog nodes, VPC → AZ → subnet grouping, network boundaries, dependency highlight), palette drag-and-drop and click-to-add, typed connections, inspector (specified / approve / clear, placement, connections), notes, local undo/redo, save as new version, history / compare / restore, PNG/SVG export, stale-approval banner                             | `apps/web/src/components/designer`, page `/w/[org]/projects/[project]/design`                                                                    | web unit (layout, draft) + `designer.spec.ts` + screenshots 1440/390                                                                                      |
| draw.io import: plain and compressed XML, AWS shape mapping, AZ/CIDR/region labels, connectors only when unambiguous, unmapped items kept as review notes, ARCH-010 review gate, import summary                                                                                                                                                                                                      | `packages/domain/src/import/drawio.ts`, `POST …/architecture/import`                                                                             | domain unit + API integration + E2E                                                                                                                       |
| M5 rule registry: 30 rules with metadata (version, category, severity, affected types, evidence, remediation, blocking, overridable, references); SEC-002…008, NET-001…006, AV-001…004, DEP-001; requirement-aware (availability, exposure, classification from decided requirements only); violation / recommendation / needs-information                                                           | `packages/domain/src/rules`, `ir/validate.ts`                                                                                                    | 19 rule tests (positive + negative per rule)                                                                                                              |
| Rule settings per organization (disable with reason, audited; structural rules always on) and finding overrides (reason, decision log, stale on evidence/version change, revoke, never modify the architecture)                                                                                                                                                                                      | `apps/api/src/rules`, `architecture/edits.ts`                                                                                                    | domain unit + `apps/api/test/rules.test.ts` (3) + E2E                                                                                                     |
| VAL-08 staleness: `compareStoredFindings` (domain) decides whether stored findings drift from today's validation (added, removed, rule version, blocking state); API flags `storedFindingsStale` and stale approvals naming the blocking rule; never rewrites stored versions                                                                                                                        | `packages/domain/src/ir/findings.ts`, `apps/api/src/architecture/architecture.service.ts`                                                        | 7 domain unit + 5 API integration (`staleness.test.ts`) + `m5.spec.ts` banner after disabling/enabling NET-006                                            |
| Private document limit (#115): `privateDocuments` entitlement (Community 10, Pro 100, Team 1000, Enterprise unlimited — product hypotheses like the other limits); `POST …/knowledge/sources` counts and inserts under a per-organization advisory lock and refuses with 402 at the limit; usage in `GET …/knowledge/status` and on the knowledge page                                               | `packages/domain/src/billing/plans.ts`, `apps/api/src/knowledge/knowledge.service.ts`, `components/knowledge`                                    | 2 domain unit + 4 API integration (`knowledge-limits.test.ts`, incl. 3 × 30 concurrent requests; without the lock this stored 11–13 of 10) + `m5.spec.ts` |
| Findings UI: findings page and designer panel (filters by severity/category/rule/resource/blocking/status, evidence, remediation, references, override controls, related documentation kept separate), severity badges on nodes, `?focus=` navigation to the canvas, stale-findings banner                                                                                                           | `apps/web/src/components/findings`, `designer`                                                                                                   | web unit (filters) + `m5.spec.ts` + 16 screenshots                                                                                                        |
| Rule registry page (search, filters, details, enable/disable with reason)                                                                                                                                                                                                                                                                                                                            | `apps/web/src/components/rules`, `/w/[org]/rules`                                                                                                | `m5.spec.ts`                                                                                                                                              |
| Knowledge base: pgvector (512-d, HNSW cosine), allowlisted fetch, chunking, durable ingestion jobs (SKIP LOCKED, backoff, 3 attempts), content-hash idempotency, private org documents, retrieval with citations and filters, sources-only mode without AI, citation validation, injection flags; `npm run kb -- seed/ingest/eval/status`                                                            | `apps/api/src/knowledge`, `packages/domain/src/knowledge`                                                                                        | 11 integration + live ingestion 32/35 sources (758 passages) + live Recall@5 1.00                                                                         |
| Knowledge base page: status (embedding model, semantic or not, answering mode), sources with job progress and errors, add private document (paste/upload/URL), search with citation previews, ask                                                                                                                                                                                                    | `apps/web/src/components/knowledge`, `/w/[org]/knowledge`                                                                                        | `m5.spec.ts` + screenshots                                                                                                                                |
| Official AWS Architecture Icons for all catalog kinds, official technology logos, Lucide UI icons; theme-aware canvas colors (light theme)                                                                                                                                                                                                                                                           | `apps/web/public/icons`, `components/brand`, `components/designer`                                                                               | screenshots dark/light × desktop/mobile                                                                                                                   |
| M5.1 lifecycle truth: stepper respects `available`; approval records architecture validation (`VALIDATION`), never `GENERATION`; overview shows "Architecture approved" (or "review needed" with the API's staleness reasons) and states that no Terraform has been generated, validated or planned; Terraform stages read "not available"; landing page lists M0–M5 accurately and M6–M9 as planned | `apps/web/src/lib/lifecycle.ts`, `components/workspace/{lifecycle-stepper,project-lifecycle}.tsx`, `app/page.tsx`, `ArchitectureService.approve` | 10 web unit (incl. rendered stepper) + API integration + `requirements.spec.ts` + screenshots `docs/screenshots/m5.1/`                                    |
| Contour design system (ADR-0018): logo kit, Schibsted Grotesk, graphite + lime tokens, OG/favicons; landing page with split early-access badge, dot-grid hero and an illustrated lifecycle section (agent chat, 3D alternative scores, isometric canvas, validation layers, a labelled Terraform example for the planned M6 stage)                                                                   | `apps/web/src/components/brand`, `app/page.tsx`                                                                                                  | screenshots dark/light × desktop/mobile (`docs/screenshots/contour/`) + `requirements.spec.ts` landing checks                                             |
| Docker targets `web`, `api`, `migrate`, `development`; compose with db, api, web; CI                                                                                                                                                                                                                                                                                                                 | root                                                                                                                                             | CI: runs on GitHub Actions (see [CI status](#ci-status)); Docker images **not built or run** (no Docker daemon here, no image job in CI)                  |

## Not implemented yet (V1 gaps, in recommended order)

1. **M5.1 remainders** (issue #78, split into #114–#118): cost per AI call (AI-04, #117), hosted embedding metering
   (#116), an independent retrieval question set (RAG-03, #118).
   Done: stored-findings and approval staleness tests (VAL-08, #114); private document limit (#115).
2. **M5 remainders:** Well-Architected and docs.aws.amazon.com ingestion (host unreachable here), provider schemas,
   semantic-embedding evaluation with keys, accessibility audit, comments on findings (RAG-01, RAG-07, VIS-07, TEAM-03).
3. **M6 Terraform generator, isolated runner, plan with temporary credentials, cost estimation** (TF-_, RUN-_, COST-*).
4. **M7 GitHub App + PRs** (GIT-*).
5. **M8 Teams/invitations, payment provider** (TEAM-*, BILL-03/05, ORG-01).
6. **M9 Ops**: Redis rate limiting, CSP, observability, backups/restore drill, security review (OPS-*).
7. Production mail transport, OAuth sign-in, session management UI (AUTH-05..07).
8. M2–M4 remainders: live AI smoke tests (needs keys), requirements-revision restore (IR-05), streaming (AI-10).

## CI status

GitHub Actions workflow `.github/workflows/ci.yml`, on every push to `main` and every pull request.

| Job                                                                               | On `main` (first green run: `ea79bff`, [run 46607405839](https://github.com/Bey0ndStack/Atlas/actions/runs/46607405839); with E2E: `5ef68ac`) | Notes                                                                                                                    |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Lint · Typecheck · Unit tests · Build (incl. `format:check`)                      | **PASS**                                                                                                                                      |                                                                                                                          |
| Integration tests (PostgreSQL 17 + pgvector), incl. `db:check` migrations-in-sync | **PASS**                                                                                                                                      |                                                                                                                          |
| Dependency audit (`npm audit --omit=dev --audit-level=high`)                      | **PASS**                                                                                                                                      |                                                                                                                          |
| E2E (Playwright, 5 journeys)                                                      | **PASS** on `5ef68ac` ([run 46692201997](https://github.com/Bey0ndStack/Atlas/actions/runs/46692201997), 5/5, 2.4 min)                        | Added by PR #105 (PR run 46612404764 also 5/5). The failure-artifact upload has not been exercised yet (no failing run). |

**Which evidence is where.** Unit, integration, API and Playwright E2E tests are **CI-verified on `main`**. Live
AI providers and hosted embeddings are not tested anywhere (no keys). Docker images are not built in CI.

**Dependabot (PR #111, merged).** Version updates propose minor and patch releases only, grouped per ecosystem. Major
upgrades are backlog issues #106–#110 (Next.js 16, @types/bcryptjs 3, TypeScript 7, NestJS 12, Vitest 5). The
Dependabot PRs proposing them (#25, #21, #19, #14, #10) were closed unmerged with links to these issues. The ignore
rules are scoped to `version-update:semver-major`, which does not affect security updates. Whether **Dependabot
alerts and security updates** are switched on in the repository settings cannot be read from a build session:
the owner should confirm it.

## Checks executed in session 8 (M5.1)

| Command                                                                                                                        | Result                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `npm run format:check`                                                                                                         | PASS                                                                                                |
| `npm run lint`                                                                                                                 | PASS (exit 0)                                                                                       |
| `npm run typecheck`                                                                                                            | PASS (exit 0)                                                                                       |
| `npm run test` (unit)                                                                                                          | PASS: domain 84, web 39 (was 29), API 36                                                            |
| `npm run test:integration` (PostgreSQL 16 + pgvector 0.6)                                                                      | PASS: web 18, API 48                                                                                |
| `npm run build` (packages, API, web)                                                                                           | PASS                                                                                                |
| `npx playwright test` (Chrome; fixture-mode API, real knowledge worker)                                                        | PASS 5/5, incl. new post-approval overview, project-list and landing-page checks                    |
| Screenshots inspected: overview after approval (1440, 390), a project approved before M5.1 (stored `GENERATION`), landing page | `docs/screenshots/m5.1/`; fixed during review: duplicated "M6" in unavailable status, wrapping link |
| Live AI providers, hosted embeddings                                                                                           | BLOCKED: no keys (scripted providers only)                                                          |
| GitHub Actions                                                                                                                 | See [CI status](#ci-status): all jobs green on `main` at `5ef68ac`, incl. E2E                       |
| Playwright E2E with CI settings, run locally (fresh `atlas_e2e` DB, no `.env`, `E2E_START_SERVERS=1`)                          | PASS 5/5 (3.2m) before opening #105                                                                 |
| Docker images                                                                                                                  | Not built: no Docker daemon in the build session, no image job in CI                                |

Session 7 (M5) checks: 215 tests, 5 journeys, live ingestion 32/35, Recall@5 1.00 on the implementer-written set,
migration 0003 rollback rehearsal — see git history of this file and the post-M5 audit.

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
- Regenerating alternatives after approval moves the project stage back to Alternatives although the approved
  version still exists; the Architecture tab shows the approval. Pre-existing; no Terraform is implied.
- Fixture AI mode is process-global and consumed in order (analyst, analyst, architect); restart the API between E2E runs.
- The designer is single-user: concurrent saves are serialized (409 + reload), not merged in real time.
- Mobile: the canvas works for viewing, selecting and click-to-add; drag-and-drop editing is desktop-first.
- The default embedder (`atlas-hash-v1`) is lexical feature hashing, not semantic; set `ATLAS_EMBEDDINGS=openai|gemini`
  with a key for semantic retrieval, then re-ingest (vectors are model-specific) and re-run `npm run kb -- eval`.
- Ingestion uses a PostgreSQL job table and an in-process poller, not BullMQ (ADR-0016); move to a separate worker
  process when ingestion volume grows.
- pgvector 0.6 has no iterative index scans: platform passages use the HNSW index (`ef_search` 100), private passages
  are searched exactly per tenant.
- Registration reveals duplicate emails (accepted, rate-limited).
- E2E needs the web **dev** server (the dev mailbox used for verification links is disabled in production) and one
  Playwright worker (the AI fixture queue is ordered). CI starts both servers through Playwright `webServer`.
- `legacy-peer-deps=true` stops npm installing peers such as `vite` for Vitest 5; see #110.

## Next recommended issue

1. Owner: confirm Dependabot alerts and security updates are enabled (Settings → Code security).
2. **"Close post-M5 audit gaps"**: AI cost per call and embedding metering (AI-04), the stored-findings staleness
   banner test (VAL-08), a per-organization private-document cap, an independent retrieval question set (RAG-03).
3. Then M6 ("Template-based HCL generator for the MVP catalog"), which has not started. In parallel, where hosts and
   keys exist: **"Ingest Well-Architected and docs.aws.amazon.com pages"**, **"Semantic embeddings: live
   verification"** and **"Live provider smoke tests"**.

## History

- Session 8: post-M5 audit; M5.1 lifecycle truth and product claims; matrix reconciled (AI-04, VAL-08, RAG-03 → PARTIAL; VIS-08 added); Contour identity (ADR-0018); landing lifecycle showcase with official icons (design only, no product capability changed); repository published as `Bey0ndStack/Atlas`, first CI run green on `main`, E2E job in CI (#105, green on `main`), Dependabot major-upgrade policy (#111, issues #106–#110).
- Session 7: M5 rule registry, security/network/availability rules, overrides, knowledge base (ADR-0015/0016/0017).
- Session 6: M3 closed (cost assumptions, combine, independent architects); M4 designer + draw.io import (ADR-0014).
- Session 5: M3 alternatives slice (migration 0002, architecture API + UI, E2E-03 partial).
- Session 4: V1 acceptance matrix; ADR-0012/0013; monorepo; NestJS API; multi-provider AI; requirements engine.
- Session 3: official Atlas eye logo kit (ADR-0011); Recursive Casual wordmark.
- Session 2: monochrome redesign (ADR-0010).
- Session 1: foundation — auth, tenancy, projects, IR v0, CI, docs.
