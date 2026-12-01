# Architecture Migration Log (Next.js → Next.js + NestJS)

Each step: what moves, how we prove nothing broke, and how to roll back. Rollback never requires a data
migration unless a step says so explicitly.

| Step | Change                                                                                                                                                                                                                                      | Regression proof                                                                                                                             | Rollback                                                                                                                                                                                                                                                                            | Status                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1    | Monorepo: app → `apps/web`; schema + migrations → `packages/db`; IR → `packages/domain`. No behavior or DB change.                                                                                                                          | Full unit, integration and E2E suites green before and after; migrations directory hash unchanged; `drizzle-kit check` clean.                | `git revert` the step commit. No data impact.                                                                                                                                                                                                                                       | ✅ done — see evidence below |
| 2    | Add `apps/api` (NestJS) with health, session guard and tenant guard using shared queries; Next.js rewrites `/api/v1/*`.                                                                                                                     | API tests: web-created session accepted, revoked session rejected, non-member 404, role matrix; web suites unchanged.                        | Remove the rewrite (`ATLAS_API_URL` unset → web serves no `/api/v1`), stop the API. No data impact.                                                                                                                                                                                 | ✅ done — see evidence below |
| 3    | AI provider layer + multi-agent orchestrator in API.                                                                                                                                                                                        | Adapter contract tests (mocked HTTP), schema-failure tests, fixture-based orchestrator tests.                                                | Feature flag `ATLAS_AI_ENABLED=false`.                                                                                                                                                                                                                                              | ✅ done — see evidence below |
| 4    | Requirements engine (M2): new tables (additive migration), endpoints, web UI.                                                                                                                                                               | Integration + E2E with fixture provider; existing suites unchanged.                                                                          | Flag off hides UI; additive tables can stay (no reads elsewhere) or be dropped by a down migration in `packages/db/rollback/`.                                                                                                                                                      | ✅ done — see evidence below |
| 5    | Architecture alternatives (M3): additive migration 0002 (4 tables, 2 enums, 1 nullable column), API module, web screens.                                                                                                                    | Domain unit + API integration + E2E-03 (fixture); all earlier suites unchanged.                                                              | Remove the controller from `AppModule`; tables can stay, or run `packages/db/rollback/0002_architecture_alternatives.down.sql`.                                                                                                                                                     | ✅ done — see evidence below |
| 6    | M3 closure + M4 designer: new API operations (combine, restore, import), web designer route, shared Nest app configuration (2 MB JSON limit). **No schema migration.**                                                                      | Domain unit + API integration (34) + 4 E2E journeys; every earlier suite unchanged.                                                          | Remove the new routes from `ArchitectureController` and the `design` page; existing versions stay readable (sources `import`/`restore`/`combined` are plain rows).                                                                                                                  | ✅ done — see evidence below |
| 7    | M5: additive migration 0003 (`vector` extension, `rule_settings`, `knowledge_sources`, `knowledge_chunks` with HNSW index, `ingestion_jobs`, 2 enums), rules + knowledge API modules, in-process ingestion worker, web screens.             | Domain unit (84) + API (84 incl. 48 integration) + web (47) + 5 E2E journeys; migrate → rollback → re-apply rehearsed on a scratch database. | Remove `RulesController`, `KnowledgeController` and `KnowledgeWorker` from `AppModule`; run `packages/db/rollback/0003_rules_and_knowledge.down.sql` (the `vector` extension is left installed). Architecture versions keep `overrides` in their IR JSON, which older code ignores. | ✅ done — see evidence below |
| 8    | M5.1 lifecycle truth: approval writes `project_stage = VALIDATION` instead of `GENERATION`; the web derives the displayed stage from `available` (stored `GENERATION`/`REVIEW` read as approved). **No schema migration, no data rewrite.** | Web unit (39, incl. 10 lifecycle), API integration (48), 5 E2E journeys; existing approved projects verified by screenshot.                  | Revert the step commit; rows written as `VALIDATION` read correctly under the old code too (the enum value already existed).                                                                                                                                                        | ✅ done — see evidence below |

## Step 1 evidence (2026-11-30)

- Files moved with `git mv` (history preserved): 171 renames.
- Migrations directory content hash unchanged: `6e42aa08be98b9cb` before and after; `db:check` clean;
  `db:migrate` is a no-op on the existing database (no data change).
- Tests before → after: unit 38 → 38 (23 domain + 15 web), integration 18 → 18, E2E 2 → 2; lint, typecheck,
  production build (standalone output includes `@atlas/*` packages) green.
- Brand scripts regenerate byte-identical logo assets from their new location.
- Fixes needed during the step (recorded for reviewers): the root `.env` is loaded with
  `node --env-file-if-exists` because Next.js only reads `.env` from its own directory; Playwright output moved
  to the repo root because writes inside `apps/web` triggered dev-server recompiles mid-test.

## Step 2 evidence (2026-11-30)

- New: `apps/api` (NestJS 11). Global guards in order: CSRF origin check → session → tenant/permission.
  Routes: `GET /api/v1/health` (public), `GET /api/v1/me`, `GET /api/v1/orgs/:org/projects[/:project]`.
- Shared, not duplicated: `findSessionUser`, `findMembershipBySlug`, `hashToken`, `SESSION_COOKIE` moved to
  `@atlas/db`; the permission matrix moved to `@atlas/domain`. The web app now calls the same code; its
  unchanged unit (15) and integration (18) suites pass on top of it.
- API tests: 9 unit (cookie parsing, env, CSRF guard), 8 integration (web-style session accepted; unknown,
  expired, suspended and revoked sessions rejected; cross-tenant 404 by org slug and project slug; VIEWER/MEMBER/
  ADMIN read access). Mutation check: removing the tenant guard's membership check fails the isolation test.
- Live check: a browser session created by signing in to the web app called `/api/v1/me` and
  `/api/v1/orgs/demo/projects` **through the web origin** (Next.js rewrite) → 200; another org → 404;
  no cookie → 401. Web E2E 2/2 green with the API running.
- Rollback rehearsed: web started with `ATLAS_API_URL` empty → `/api/v1/*` 404, `/api/health` ok, login 200.
- Bug found by the new tests and fixed: cookie names with a leading space (`" =x"`) parsed as an empty name.
- Note: Nest runs guards only on existing routes, so the HTTP-level CSRF test lands with the first write route
  (step 4); the guard itself is unit-tested now.

## Step 4 evidence (2026-11-30) — requirements engine (M2)

- Additive migration `0001_requirements_engine` (tables `requirements_messages`, `requirements_revisions`,
  `ai_runs`, enum `message_role`); no existing table touched. Rollback SQL:
  `packages/db/rollback/0001_requirements_engine.down.sql`.
- Rollback rehearsed on a scratch database: up → down leaves the 10 original tables and 1 migration record;
  re-up restores all 13 tables.
- Domain engine (`@atlas/domain/requirements`): deterministic application of AI updates — `user_stated` requires
  a verbatim quote found in the user's messages, otherwise downgraded to `inferred` (needs rationale) or
  skipped; user decisions are never overwritten; every change re-validated against the IR schema;
  ≤3 clarification questions with deterministic fallbacks. 12 unit tests.
- API: `GET/POST …/requirements`, `…/messages`, `…/decisions`, `…/revisions[/:n]`. 11 integration tests
  (PRD extraction, injection boundary, invalid output never persisted, 503 without providers, decisions and
  immutable history, cross-tenant 404, viewer 403, HTTP CSRF, 402 plan limit before any model call).
- Web: requirements workspace on the project page (chat + live IR with provenance, approve/reject/edit;
  usable without AI). Stepper shows real progress. E2E-02 (fixture mode) passes with the full journey.
- Regression: all previous unit/integration/E2E suites unchanged and green; production builds of web + API.
- Rollback without data loss: `ATLAS_AI_ENABLED=false` (chat disabled, manual editing still works) or unset
  `ATLAS_API_URL` (web shows "Atlas API not connected"); tables may remain.

## Step 5 evidence (2026-11-30) — architecture alternatives (M3)

- Migration `0002_architecture_alternatives.sql` is additive only: `architecture_alternative_sets`,
  `architecture_versions` (unique per project + version), `architecture_decisions`, `decision_comments`, enums
  `alternative_set_status` and `architecture_version_status`, and nullable `projects.approved_requirements_revision`.
  Existing rows are untouched.
- Rollback rehearsed on a scratch database: up → 17 tables / 3 migration records; down → 13 tables / 2 records and
  the new column gone; up again → 17 / 3.
- Business logic stays out of Next.js: patterns, scoring, edits and diffs are pure functions in `@atlas/domain`;
  persistence and authorization are in `apps/api/src/architecture`. The web app only renders and calls the API.
- Tests before → after: domain 48 → 54 (5 edit/diff tests, 1 EKS eligibility test), API 36 unit unchanged, API
  integration 19 → 27, web 33 unchanged, E2E 3 → 3 (the requirements journey now continues through alternatives).

## Step 6 evidence (2026-11-30) — M3 closure and M4 visual designer

- No database migration: combined, restored and imported architectures are ordinary `architecture_versions` rows
  (`source` = `combined` | `restore` | `import`; `pattern` is null for them); the import report is stored in the
  version `summary`. Rollback is removing the routes; no data cleanup is required.
- Business rules remain in `@atlas/domain` (`combine.ts`, `cost.ts`, `import/drawio.ts`, `edits.ts`, ARCH-010 in
  `validate.ts`); the NestJS API persists and authorizes; the web designer only renders and sends typed edits.
- `configureApp()` is shared by `main.ts` and the integration-test app so tests run with the production HTTP
  settings (global prefix, 2 MB JSON limit).
- Tests before → after: domain 54 → 62, API unit 36 → 36, API integration 27 → 34, web 33 → 39, E2E 3 → 4
  (designer journey added; the requirements journey now ends with a canvas edit and re-approval).

## Step 7 evidence (2026-11-30) — M5 rule registry and knowledge base

- Migration `0003_rules_and_knowledge` is additive; it starts with `CREATE EXTENSION IF NOT EXISTS vector`
  (pgvector 0.6 locally; CI uses `pgvector/pgvector:pg17`).
- Rollback rehearsal on a scratch database: migrate (4 migrations, 21 tables) → `0003…down.sql` (3 migrations,
  17 tables; earlier tables untouched) → migrate again (4 migrations, 21 tables, HNSW index present).
- Business rules stay in `@atlas/domain` (`rules/`, `ir/validate.ts`, `knowledge/`); the API persists, authorizes
  and runs ingestion; React only renders and sends typed edits or requests.
- Existing behavior preserved: ARCH-000…010 and SEC-001 produce the same findings through the registry (domain
  tests); the reference architecture and the patterns were made realistic (2 AZs, gateways, HTTPS listener) so
  the new rules pass on them; M1–M4 integration and E2E suites pass unchanged except where new findings are
  expected.
- Tests before → after: domain 62 → 84, API unit 36 → 36, API integration 34 → 48, web 39 → 47, E2E 4 → 5.

## Step 8 evidence (2026-12-01) — M5.1 lifecycle truth

- No migration: `VALIDATION` was already a `project_stage` value; only the stage that approval writes changed.
- Projects approved earlier keep `GENERATION` in the database. `effectiveStage` maps any unavailable stage to the
  last available one, so they display as "Architecture approved" (screenshot
  `docs/screenshots/m5.1/overview-legacy-generation-stage-desktop.png`). M6 will write `GENERATION` only when a
  Terraform bundle actually exists; a data correction can be added then if needed.
- Tests before → after: web unit 29 → 39; API integration unchanged in count (one assertion changed from
  `GENERATION` to `VALIDATION`); E2E 5 → 5 with new post-approval checks in `requirements.spec.ts`.
