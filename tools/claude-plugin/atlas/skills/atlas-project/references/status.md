# Atlas — current status

**Snapshot verified on 2026-12-12 (~01:40 Cairo)** by: GitHub REST (`gh api repos/Bey0ndStack/Atlas/...`), local git and tests, AWS read-only calls, repo docs.
Anything below older than 7 days must be re-checked (`atlas-refresh`).

## Repository and CI

| Item                      | State                                                                                                                                                                                                                                                                                                                                        | Verified by                      |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Repo                      | `Bey0ndStack/Atlas`, private, org `Bey0ndStack` (zero). No branch protection: GitHub returns HTTP 403 "upgrade to Pro or make public"                                                                                                                                                                                                        | GitHub REST, 2026-12-11          |
| `main`                    | `b24a397` (PR #138: promote `dev`; includes #131–#137). CI on every PR head was green; re-check the push run on `main`                                                                                                                                                                                                                       | GitHub REST actions/runs         |
| Merged this stretch       | #124–#129 (audit gaps, generator, themes, ADR-0019) · #130 Dependabot · #131 Anthropic adapter fix · #132 plugin · #133 UI/chat fixes · #134 promote · #135 plugin docs · **#136** SMTP transport + honest `/api/health` · **#137** `infra/` + Infra/Deploy workflows + ADR-0020 · **#138** promote · #119–#122 closed as superseded by #124 | GitHub REST                      |
| `dev`                     | = `main` except the merge commit of #138                                                                                                                                                                                                                                                                                                     | `git log origin/main origin/dev` |
| Open PRs                  | none at the time of writing (this refresh is a docs PR)                                                                                                                                                                                                                                                                                      | GitHub REST                      |
| Merged to `main` via #134 | **#131** Anthropic adapter fix · **#132** this plugin · **#133** UI/chat fixes (truthful lifecycle copy, chat retry endpoint + UI, RTL/a11y, skip link; see `defects.md` Fixed) · docs hand-off, all with green CI                                                                                                                           | GitHub REST                      |
| Issues                    | ≈41 open / ≈61 closed (search API count)                                                                                                                                                                                                                                                                                                     | GitHub REST search               |

## Product state

- **V1 = 99 acceptance criteria** (`docs/V1_ACCEPTANCE.md`): **37 PASS · 27 PARTIAL · 7 BLOCKED · 28 NOT BUILT** (counted by script in that file, line "Totals at this revision").
- Delivered: M0 foundation, M1 app shell (auth, workspaces, RBAC, projects), M2 requirements engine, M3 alternatives + scoring + versions, M4 visual designer (React Flow) + draw.io import, M5 rule registry (30 rules) + findings + knowledge base (pgvector), M5.1 lifecycle truth, Contour design system (ADR-0018), AA-verified light/dark themes, designer lazy-loading.
- **M6 (Terraform) started**: pure function `generateTerraform({ir, approved})` in `packages/domain/src/terraform` with template modules network, edge, compute, data; API endpoints + zip download; web "Terraform" tab. It **refuses** instead of defaulting (not approved, blocking findings, unsupported kinds, `connects_to`, EKS, autoscaling group, HTTPS listener, unresolved properties, no `secured_by` security group).
- **Never verified**: generated Terraform has not been run through `terraform fmt/validate/plan`, TFLint or Checkov (no runner, no binary). Only an offline static check of arguments and references was done (see `ai-evals.md`).
- **Deployment (2026-12-12)**: `infra/` defines a single-EC2 deployment (ADR-0020). **Nothing has been applied to AWS.** The Infra and Deploy workflows are inert until repository variables are set (see `deploy-and-owner-inputs.md`).
- Real workflow today: sign up → project → requirements chat → alternatives → designer → findings → approve → generate Terraform (for supported kinds) → download. Not implemented: validation runner, plan, AWS price estimation, GitHub PR delivery, teams/invitations, billing provider, Redis rate limiting, OAuth, monitoring. Production mail is implemented (SMTP) but only unit-tested with a mock; backups exist as scripts in `infra/` and were never run.

## Tests (last known, 2026-12-11, local PostgreSQL 16 + pgvector)

unit: domain 162 · web 152 · api 58 · API integration 56 plus 2 new retry tests (requirements suite: 13 pass locally) · web integration 18 · E2E: CI green on `main`, not re-run locally on `dev`.
Typecheck and lint clean. Local `npx vitest run src/ai` on the fix branch: 33 passed.

## Stale documents (fix when touched)

- `docs/IMPLEMENTATION_STATUS.md` header still says "Last updated 2026-12-01 · session 8" although totals were updated.
- `docs/TERRAFORM_GENERATION.md` §6 describes only the network layer; compute/data/edge modules and the API exist now.
- Project doc `atlas/IMPLEMENTATION_STATUS.md` (claude.ai Project) is dated 2026-12-01, says M6 not started and 37/22/7/33 — superseded by this file and `atlas/STATE.md`.
- Landing page (`apps/web/src/app/page.tsx`) still says Terraform generation is "planned for M6": deliberately conservative marketing copy; revisit when the validation runner exists.

## Open decisions waiting for the owner

1. First target customer: consultants vs small teams without a platform engineer (asked 2026-12-11, unanswered).
2. (done 2026-12-11) #119–#122 closed as superseded by #124; Dependabot #130 merged with green CI.
3. Support `connects_to` relationships in the generator (today: refuse)?
4. Fix the UI/chat defects (`defects.md`) in a branch + PR, or open GitHub issues first?
5. Promotion done (#134). The owner said on 2026-12-11 23:45 "you may do everything"; keep working through PRs with green CI, never by direct push to `main`.
6. (decided 2026-12-12) Hosting: one EC2 t4g.small, Frankfurt. Waiting for the owner to run the bootstrap stack and set the GitHub variables, or to authorise Claude to do it (see `deploy-and-owner-inputs.md`).
