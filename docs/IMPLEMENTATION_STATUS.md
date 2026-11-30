# Implementation Status

_Last updated: 2026-11-30 · session 3 (official Atlas logo kit, casual wordmark)._ Update this file in every PR that changes behavior.
It is the hand-off document for the next session: read it, then [ROADMAP.md](ROADMAP.md).

## Repository & GitHub

| Item                                       | Status                                                                                                                                                                             |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub organization                        | The org is **`Bey0ndStack`** (zero, not "o"). `BeyondStack` does not resolve.                                                                                                      |
| Repository `Bey0ndStack/beyondstack-atlas` | **Not created yet.** The build session had read access to public org repos only; creating repos, pushing, and creating milestones/issues were not permitted from that environment. |
| Milestones M0–M9, labels, 72 issues        | Defined in `.github/backlog/backlog.mjs`; **not yet applied**. Validated with `npm run github:bootstrap -- --dry-run`.                                                             |
| Branch protection                          | Not configured (needs the repo; see backlog M0).                                                                                                                                   |

To publish (from a machine with `gh` authenticated as an org member):

```bash
gh repo create Bey0ndStack/beyondstack-atlas --private \
  --description "AI-powered cloud architecture engineering platform that transforms user requirements into intelligent, visual, validated cloud architectures and Infrastructure as Code."
git remote add origin https://github.com/Bey0ndStack/beyondstack-atlas.git
git push -u origin main
node scripts/github/bootstrap.mjs --repo Bey0ndStack/beyondstack-atlas   # labels, milestones, issues (idempotent)
```

## Implemented

| Capability                                                                                 | Where                                                       | Verified by                                                  |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------ |
| Registration, login, logout, DB sessions (hashed tokens, sliding expiry)                   | `src/server/auth/*`, `src/app/(auth)`                       | integration + E2E                                            |
| Email verification (POST confirm, single-use, 24 h), resend                                | same                                                        | integration + E2E                                            |
| Password reset (non-enumerating, 1 h, revokes sessions), change password                   | same                                                        | integration + E2E                                            |
| Personal organization per user, memberships, RBAC matrix                                   | `src/server/tenancy/*`                                      | unit + integration                                           |
| Tenant isolation (404 for non-members; org filter on every query incl. by UUID)            | `src/server/projects/service.ts`                            | integration (mutation-checked) + E2E                         |
| Projects: create (requires verified email), list, view, edit, archive/restore              | `src/app/w/[org]/projects/*`                                | integration + E2E                                            |
| Project history (activity events)                                                          | `src/server/audit`, project page                            | integration + E2E                                            |
| Dashboard / overview, settings (profile, password, plan & usage)                           | `src/app/w/[org]/*`                                         | E2E + screenshots                                            |
| Plans & entitlements (active project limit), usage events                                  | `src/server/billing/*`                                      | unit + integration                                           |
| Design system: BeyondStack tokens, Instrument Sans/JetBrains Mono, dark/light              | `src/app/globals.css`, `src/components/ui`                  | screenshots                                                  |
| Landing page with honest "working now / roadmap" status                                    | `src/app/page.tsx`                                          | E2E                                                          |
| Rate limiting (in-memory), safe redirects, log redaction, env validation, security headers | `src/server/*`, `next.config.ts`                            | unit                                                         |
| Dev mail outbox + `/dev/mailbox` (404 in production)                                       | `src/server/mail`, `src/app/dev/mailbox`                    | E2E                                                          |
| Health endpoint `/api/health` (DB readiness)                                               | `src/app/api/health`                                        | manual (curl)                                                |
| Requirements IR v0 + missing-information detection                                         | `src/domain/ir/requirements-ir.ts`                          | unit                                                         |
| Architecture IR v0, provenance states, MVP catalog, typed relationships                    | `src/domain/ir/*`                                           | unit                                                         |
| Deterministic structural validator (ARCH-000…009, SEC-001)                                 | `src/domain/ir/validate.ts`                                 | unit (16 cases)                                              |
| Demo seed (labeled demo data), Docker/compose, CI workflow, Dependabot                     | `scripts/seed.ts`, `Dockerfile`, `compose.yaml`, `.github/` | seed run locally; **CI and Docker not executed** (see below) |

## Partially implemented

- **Requirements/Architecture IR:** library only — no persistence, no UI, no AI. Lifecycle stages in the UI
  are labeled "planned · M<n>" and are not interactive.
- **Mail:** only the dev outbox transport. Production startup intentionally fails until a real transport exists.
- **OAuth:** data model only (`oauth_accounts`); no provider.
- **Organizations:** personal only; no team creation/invitations UI (roles work and are tested at service level).

## Not implemented (planned)

AI requirements chat & LLM abstraction (M2) · alternatives, scoring, approvals, architecture versions (M3) ·
visual designer (M4) · rules engine beyond SEC-001, RAG (M5) · Terraform generator, runner, fmt/validate/
TFLint/Checkov, ZIP (M6) · Git integrations (M7) · payments, teams (M8) · monitoring, backups, CSP (M9).

## Session 3 (2026-11-30): official Atlas logo

Installed the supplied _Atlas Pipeline_ logo kit (ADR-0011): kit files unmodified in `public/brand/kit`,
tight-viewBox UI copies, `AtlasLogo` lockup/stacked/mark variants (dark/light), favicon + apple-touch +
Open Graph/Twitter image per the kit's usage notes. Retired the holographic "A" logo and its generator. Then re-set the "ATLAS" wordmark in Recursive Casual
(weight 700) across all lockups and the OG image (`scripts/brand/casual_wordmark.py`); kit originals untouched.
Results: lint ✅, typecheck ✅, format ✅, unit 38/38 ✅, integration 18/18 ✅, E2E 2/2 ✅, `next build` ✅,
screenshots (1440/390 × dark/light) reviewed.

## Session 2 (2026-11-30): monochrome redesign

Visual-only change; no behavior changed. Corporate brand inspected from the website source
(`Bey0ndStack/.github`, no public URL found): accent `#33D6C5` adopted as `--atlas-brand`; official logo kept
unmodified as a footer credit. Results: lint ✅, typecheck ✅, format ✅, unit 38/38 ✅, integration 18/18 ✅,
E2E 2/2 ✅, `next build` ✅, screenshots of all 12 screens at 1440px and 390px in dark and light, no horizontal
overflow. Known limitation: `theme-color` meta uses literal hex (browsers can't read CSS variables there).

## Checks executed in the first session (2026-11-30)

| Command                                            | Result                                                 |
| -------------------------------------------------- | ------------------------------------------------------ |
| `npm run lint`                                     | ✅ 0 problems                                          |
| `npm run typecheck`                                | ✅                                                     |
| `npm run format:check`                             | ✅                                                     |
| `npm test` (unit)                                  | ✅ 38/38                                               |
| `npm run test:integration` (PostgreSQL 16 local)   | ✅ 18/18                                               |
| Mutation check: remove tenant filter in `loadById` | ✅ isolation test fails as expected, then restored     |
| `npx playwright test` (system Chrome, dev server)  | ✅ 2/2 (full journey; cross-tenant 404)                |
| `next build`                                       | ✅                                                     |
| `drizzle-kit check`                                | ✅ no drift                                            |
| `npm audit --omit=dev`                             | ✅ 0 vulnerabilities (after `postcss` override)        |
| GitHub Actions CI                                  | ⏳ not run — repository not yet on GitHub              |
| `docker compose up` / image build                  | ⏳ not run — no Docker daemon in the build environment |

## Known issues / decisions to revisit

- `.npmrc` `legacy-peer-deps=true` works around an npm 10 resolver crash with Vitest 4 peers.
- Diverged from Makka's Prisma convention → Drizzle (ADR-0002).
- Registration reveals whether an email is registered (accepted; rate-limited).
- In-memory rate limiting is single-instance only.
- Slug uniqueness under concurrent creation relies on the DB unique index (rare race returns a generic error).

## Next recommended issue

**M1 — "Production mail transport"**, then **M2 — "Provider-agnostic LLM abstraction"** followed by
**"Persist conversations and requirements revisions"**. Before M2 begins, apply the GitHub backlog and
enable branch protection.
