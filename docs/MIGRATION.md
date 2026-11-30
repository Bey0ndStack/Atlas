# Architecture Migration Log (Next.js → Next.js + NestJS)

Each step: what moves, how we prove nothing broke, and how to roll back. Rollback never requires a data
migration unless a step says so explicitly.

| Step | Change                                                                                                                  | Regression proof                                                                                                              | Rollback                                                                                                                       | Status  |
| ---- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------- |
| 1    | Monorepo: app → `apps/web`; schema + migrations → `packages/db`; IR → `packages/domain`. No behavior or DB change.      | Full unit, integration and E2E suites green before and after; migrations directory hash unchanged; `drizzle-kit check` clean. | `git revert` the step commit. No data impact.                                                                                  | planned |
| 2    | Add `apps/api` (NestJS) with health, session guard and tenant guard using shared queries; Next.js rewrites `/api/v1/*`. | API tests: web-created session accepted, revoked session rejected, non-member 404, role matrix; web suites unchanged.         | Remove the rewrite (`ATLAS_API_URL` unset → web serves no `/api/v1`), stop the API. No data impact.                            | planned |
| 3    | AI provider layer + multi-agent orchestrator in API.                                                                    | Adapter contract tests (mocked HTTP), schema-failure tests, fixture-based orchestrator tests.                                 | Feature flag `ATLAS_AI_ENABLED=false`.                                                                                         | planned |
| 4    | Requirements engine (M2): new tables (additive migration), endpoints, web UI.                                           | Integration + E2E with fixture provider; existing suites unchanged.                                                           | Flag off hides UI; additive tables can stay (no reads elsewhere) or be dropped by a down migration in `packages/db/rollback/`. | planned |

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
