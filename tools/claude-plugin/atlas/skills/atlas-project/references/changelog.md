# Plugin changelog (append-only, newest first)

Format: `date (Cairo) — what changed — how verified`. The refresh skill appends here on every run.

- 2026-12-12 — Merged #133 into `dev` and promoted `dev` to `main` via #134 (`75fe5c4`); CI green on both PR heads (E2E needed one fix: the landing text assertion) — GitHub REST.
- 2026-12-12 — **v0.1.2.** Merged #136 (SMTP transport, honest `/api/health`), #137 (`infra/`, Infra + Deploy workflows, ADR-0020) and #138 (dev → main, `main` = `b24a397`); all CI jobs green, including the new Infra validate job (real `terraform fmt/init/validate` 1.12.2, checkov, cfn-lint, shellcheck, compose and Caddy validation). Production memory measured locally (API ≈ 88 MB, web ≈ 200 MB, PostgreSQL ≈ 87 MB). AWS account read-only survey: no EC2/RDS, 0 USD credits, GitHub OIDC provider and other projects' roles/users already exist (do not touch). Nothing applied to AWS. — GitHub REST, local runs, AWS Pricing API.
- 2026-12-11 — Closed #119–#122 (superseded by #124, branches kept); merged Dependabot #130 to `main` (CI green) — GitHub REST.
- 2026-12-11 — Merged #131 and #132 into `dev` (CI green); opened #133 with the UI/chat fixes (D-01…D-12, D-18, D-19 moved to Fixed) — GitHub REST + local tests (API integration 13 pass in the requirements suite, web unit 145, API unit 58, lint, typecheck).
- 2026-12-11 — PR #131 opened for the Anthropic adapter fix (GitHub REST).
- 2026-12-11 — **v0.1.0 created.** Status from GitHub REST (`main` 7a9cd88, CI green, open PRs #119–#122/#130) and repo docs; defects from the local audit (axe + Playwright + chat test); Anthropic adapter findings and Terraform evaluation (17 live calls, offline static checker, Checkov offline); competitor research from web pages fetched the same day (see `atlas-research/references/competitors.md` for per-claim sources); Vercel Hobby terms quoted from vercel.com/terms (last updated 2026-10-19).
