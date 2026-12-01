# Implementation Status

_Last updated: 2026-12-01 · session 8 (M5.1 stabilization: truthful lifecycle and product claims; post-M5 audit reconciled)._
Update this file in every PR that changes behavior. It is the hand-off document for the next session: read it,
then [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) (what "done" means), [MIGRATION.md](MIGRATION.md) and
[ROADMAP.md](ROADMAP.md).

## Where things stand

- **V1 definition:** [V1_ACCEPTANCE.md](V1_ACCEPTANCE.md) — the full product (teams, billing, RAG, Git, plan, cost),
  AWS + Terraform only. Current totals (99 criteria): 37 PASS · 22 PARTIAL · 7 BLOCKED by credentials or network · 33 NOT BUILT.
  PASS is local: CI has never run because the repository is not published.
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

| Item                                                  | Status                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| GitHub organization                                   | **`Bey0ndStack`** (zero). `BeyondStack` does not resolve.                                                                |
| Repository `Bey0ndStack/beyondstack-atlas`            | **Not created yet** — the build sessions cannot create repos or push to the org.                                         |
| Milestones M0–M9, 16 labels, 92 issues (54 delivered) | Defined in `.github/backlog/backlog.mjs`; apply with `npm run github:bootstrap -- --repo Bey0ndStack/beyondstack-atlas`. |

```bash
gh repo create Bey0ndStack/beyondstack-atlas --private --source . --push
node scripts/github/bootstrap.mjs --repo Bey0ndStack/beyondstack-atlas
```

## Layout

```
apps/web        Next.js — UI, auth flows, workspaces, projects, designer, settings; proxies /api/v1 → API
apps/api        NestJS — guards (CSRF → session → tenant), AI providers/agents, requirements, architecture, rules, knowledge (+ worker, `kb` CLI)
packages/db     Drizzle schema, migrations 0000–0003 (0003 needs pgvector), rollback SQL, shared identity queries, seed
packages/domain IR schemas, catalog, rule registry + validator, requirements engine, patterns, scoring, cost, combine, edits/diff, draw.io import, knowledge (chunking, local embedder, injection flags, citation checks), permissions, plans (pure)
```

## Implemented and verified

| Capability                                                                                                                                                                                                                                                                                                                                                                                           | Where                                                                                                                                            | Verified by                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Auth: register, verify (POST), login, logout, reset, change password; DB sessions with hashed tokens                                                                                                                                                                                                                                                                                                 | `apps/web/src/server/auth`                                                                                                                       | integration + E2E                                                                                                      |
| Personal workspaces, RBAC matrix (shared web + API), tenant isolation (404 for non-members)                                                                                                                                                                                                                                                                                                          | `packages/domain/authz`, `apps/web/src/server/tenancy`, `apps/api/src/tenancy`                                                                   | unit, integration (web + API), E2E, mutation checks                                                                    |
| Projects CRUD, archive/restore, history, dashboard, settings, plans/entitlements                                                                                                                                                                                                                                                                                                                     | `apps/web`                                                                                                                                       | integration + E2E                                                                                                      |
| NestJS API: health, `/me`, read-only projects, global CSRF/session/tenant guards; same cookie as web                                                                                                                                                                                                                                                                                                 | `apps/api`                                                                                                                                       | 8 API integration tests + live browser check through the proxy                                                         |
| AI providers: Anthropic, OpenAI, Gemini, xAI (real HTTP adapters); key **and** model required; status endpoint                                                                                                                                                                                                                                                                                       | `apps/api/src/ai`                                                                                                                                | contract tests with mocked HTTP; **no live calls yet (no keys)**                                                       |
| Structured output with ≤2 repairs; role-based agents with fallback; independent architect panel                                                                                                                                                                                                                                                                                                      | `apps/api/src/ai`                                                                                                                                | unit                                                                                                                   |
| AI metering per provider, monthly allowance enforced before calling a model (402)                                                                                                                                                                                                                                                                                                                    | `apps/api/src/ai/usage.service.ts`                                                                                                               | integration                                                                                                            |
| Requirements engine (M2): conversation, extraction, provenance rules, user decisions, ≤3 questions, immutable revisions, AI-run audit                                                                                                                                                                                                                                                                | `packages/domain/src/requirements`, `apps/api/src/requirements`                                                                                  | 12 unit + 11 integration                                                                                               |
| Requirements UI: chat + live IR with provenance badges, approve/reject/edit, works without AI; real stage progress                                                                                                                                                                                                                                                                                   | `apps/web/src/components/requirements`                                                                                                           | E2E-02 (fixture mode) + screenshots 1440/390                                                                           |
| Architecture IR v0, catalog, deterministic validator (ARCH-000…010, SEC-001)                                                                                                                                                                                                                                                                                                                         | `packages/domain/src/ir`                                                                                                                         | unit                                                                                                                   |
| Architecture alternatives (M3): pattern library (ECS Fargate, EC2 ASG, EKS only with high ops maturity), 9-dimension rule-based scoring with user weights, architect narrative + independent reviewer on another provider (rules fallback), immutable versions, typed edits, version diff, select/reject/reconsider, approve values, approve for Terraform, decision log + comments                  | `packages/domain/src/architecture`, `apps/api/src/architecture`                                                                                  | 19 unit + 8 integration (incl. 404 cross-tenant, viewer 403, CSRF)                                                     |
| Architecture UI: project tabs, alternatives comparison, expandable score rules, priorities, reject-with-reason, values-only-you-provide form, approval, version history, decision log                                                                                                                                                                                                                | `apps/web/src/components/architecture`                                                                                                           | E2E-03 (fixture mode) + screenshots 1440/390                                                                           |
| M3 closure: rough IR-derived cost assumptions on every alternative (explicitly not a price), combining whole layers of two versions (refused with reasons when invalid), two independent architects + reviewer on a third provider with disagreements kept                                                                                                                                           | `packages/domain/src/architecture/{cost,combine}.ts`, `apps/api/src/architecture`                                                                | domain unit + API integration (scripted providers) + E2E                                                               |
| M4 visual designer: React Flow canvas (catalog nodes, VPC → AZ → subnet grouping, network boundaries, dependency highlight), palette drag-and-drop and click-to-add, typed connections, inspector (specified / approve / clear, placement, connections), notes, local undo/redo, save as new version, history / compare / restore, PNG/SVG export, stale-approval banner                             | `apps/web/src/components/designer`, page `/w/[org]/projects/[project]/design`                                                                    | web unit (layout, draft) + `designer.spec.ts` + screenshots 1440/390                                                   |
| draw.io import: plain and compressed XML, AWS shape mapping, AZ/CIDR/region labels, connectors only when unambiguous, unmapped items kept as review notes, ARCH-010 review gate, import summary                                                                                                                                                                                                      | `packages/domain/src/import/drawio.ts`, `POST …/architecture/import`                                                                             | domain unit + API integration + E2E                                                                                    |
| M5 rule registry: 30 rules with metadata (version, category, severity, affected types, evidence, remediation, blocking, overridable, references); SEC-002…008, NET-001…006, AV-001…004, DEP-001; requirement-aware (availability, exposure, classification from decided requirements only); violation / recommendation / needs-information                                                           | `packages/domain/src/rules`, `ir/validate.ts`                                                                                                    | 19 rule tests (positive + negative per rule)                                                                           |
| Rule settings per organization (disable with reason, audited; structural rules always on) and finding overrides (reason, decision log, stale on evidence/version change, revoke, never modify the architecture)                                                                                                                                                                                      | `apps/api/src/rules`, `architecture/edits.ts`                                                                                                    | domain unit + `apps/api/test/rules.test.ts` (3) + E2E                                                                  |
| Findings UI: findings page and designer panel (filters by severity/category/rule/resource/blocking/status, evidence, remediation, references, override controls, related documentation kept separate), severity badges on nodes, `?focus=` navigation to the canvas, stale-findings banner                                                                                                           | `apps/web/src/components/findings`, `designer`                                                                                                   | web unit (filters) + `m5.spec.ts` + 16 screenshots                                                                     |
| Rule registry page (search, filters, details, enable/disable with reason)                                                                                                                                                                                                                                                                                                                            | `apps/web/src/components/rules`, `/w/[org]/rules`                                                                                                | `m5.spec.ts`                                                                                                           |
| Knowledge base: pgvector (512-d, HNSW cosine), allowlisted fetch, chunking, durable ingestion jobs (SKIP LOCKED, backoff, 3 attempts), content-hash idempotency, private org documents, retrieval with citations and filters, sources-only mode without AI, citation validation, injection flags; `npm run kb -- seed/ingest/eval/status`                                                            | `apps/api/src/knowledge`, `packages/domain/src/knowledge`                                                                                        | 11 integration + live ingestion 32/35 sources (758 passages) + live Recall@5 1.00                                      |
| Knowledge base page: status (embedding model, semantic or not, answering mode), sources with job progress and errors, add private document (paste/upload/URL), search with citation previews, ask                                                                                                                                                                                                    | `apps/web/src/components/knowledge`, `/w/[org]/knowledge`                                                                                        | `m5.spec.ts` + screenshots                                                                                             |
| Official AWS Architecture Icons for all catalog kinds, official technology logos, Lucide UI icons; theme-aware canvas colors (light theme)                                                                                                                                                                                                                                                           | `apps/web/public/icons`, `components/brand`, `components/designer`                                                                               | screenshots dark/light × desktop/mobile                                                                                |
| M5.1 lifecycle truth: stepper respects `available`; approval records architecture validation (`VALIDATION`), never `GENERATION`; overview shows "Architecture approved" (or "review needed" with the API's staleness reasons) and states that no Terraform has been generated, validated or planned; Terraform stages read "not available"; landing page lists M0–M5 accurately and M6–M9 as planned | `apps/web/src/lib/lifecycle.ts`, `components/workspace/{lifecycle-stepper,project-lifecycle}.tsx`, `app/page.tsx`, `ArchitectureService.approve` | 10 web unit (incl. rendered stepper) + API integration + `requirements.spec.ts` + screenshots `docs/screenshots/m5.1/` |
| Contour design system (ADR-0018): logo kit, Schibsted Grotesk, graphite + lime tokens, OG/favicons; landing page with split early-access badge, dot-grid hero and an illustrated lifecycle section (agent chat, 3D alternative scores, isometric canvas, validation layers, a labelled Terraform example for the planned M6 stage)                                                                   | `apps/web/src/components/brand`, `app/page.tsx`                                                                                                  | screenshots dark/light × desktop/mobile (`docs/screenshots/contour/`) + `requirements.spec.ts` landing checks          |
| Docker targets `web`, `api`, `migrate`, `development`; compose with db, api, web; CI                                                                                                                                                                                                                                                                                                                 | root                                                                                                                                             | **not executed** (no Docker daemon; repo not on GitHub)                                                                |

## Not implemented yet (V1 gaps, in recommended order)

1. **M5.1 remainders:** publish the repository and get CI green (owner approval needed); close the audit gaps —
   cost per AI call and embedding metering (AI-04), a test for the stored-findings staleness banner (VAL-08), a
   per-organization private-document cap, an independent retrieval question set (RAG-03).
2. **M5 remainders:** Well-Architected and docs.aws.amazon.com ingestion (host unreachable here), provider schemas,
   semantic-embedding evaluation with keys, accessibility audit, comments on findings (RAG-01, RAG-07, VIS-07, TEAM-03).
3. **M6 Terraform generator, isolated runner, plan with temporary credentials, cost estimation** (TF-_, RUN-_, COST-*).
4. **M7 GitHub App + PRs** (GIT-*).
5. **M8 Teams/invitations, payment provider** (TEAM-*, BILL-03/05, ORG-01).
6. **M9 Ops**: Redis rate limiting, CSP, observability, backups/restore drill, security review (OPS-*).
7. Production mail transport, OAuth sign-in, session management UI (AUTH-05..07).
8. M2–M4 remainders: live AI smoke tests (needs keys), requirements-revision restore (IR-05), streaming (AI-10).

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
| GitHub Actions, Docker images                                                                                                  | Not run: repository not published, no Docker daemon. CI has never run.                              |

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

## Next recommended issue

**M5.1 — "Publish the repository and get CI green"** (needs owner approval to create the private repository), then
**"Close post-M5 audit gaps"**. M6 ("Template-based HCL generator for the MVP catalog") follows; it has not started. In parallel, where the hosts and keys exist: **"Ingest Well-Architected and
docs.aws.amazon.com pages"**, **"Semantic embeddings: live verification"** and **"Live provider smoke tests"**.

## History

- Session 8: post-M5 audit; M5.1 lifecycle truth and product claims; matrix reconciled (AI-04, VAL-08, RAG-03 → PARTIAL; VIS-08 added); Contour identity (ADR-0018); landing lifecycle showcase with official icons (design only, no product capability changed).
- Session 7: M5 rule registry, security/network/availability rules, overrides, knowledge base (ADR-0015/0016/0017).
- Session 6: M3 closed (cost assumptions, combine, independent architects); M4 designer + draw.io import (ADR-0014).
- Session 5: M3 alternatives slice (migration 0002, architecture API + UI, E2E-03 partial).
- Session 4: V1 acceptance matrix; ADR-0012/0013; monorepo; NestJS API; multi-provider AI; requirements engine.
- Session 3: official Atlas eye logo kit (ADR-0011); Recursive Casual wordmark.
- Session 2: monochrome redesign (ADR-0010).
- Session 1: foundation — auth, tenancy, projects, IR v0, CI, docs.
