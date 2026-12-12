# Atlas — decisions and reasons

**Verified on 2026-12-12** (ADR table; product decisions below last checked 2026-12-11) from `docs/adr/*`, `docs/PRICING.md`, `docs/HANDOFF_2026-12-11.md`, and owner messages in session.

## ADRs (docs/adr)

| ADR         | Decision (one line)                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 0001        | Modular monolith on Next.js (superseded in part by 0012)                                                                                       |
| 0002        | Drizzle ORM · 0003 PostgreSQL                                                                                                                  |
| 0004        | Server-side session auth (hashed tokens in DB)                                                                                                 |
| 0005        | Organization tenancy (404 for non-members)                                                                                                     |
| 0006        | Requirements IR and Architecture IR are separate                                                                                               |
| 0007        | **Deterministic Terraform generation** — templates, never the LLM                                                                              |
| 0008        | Isolated Terraform runner (planned, not built)                                                                                                 |
| 0009        | Plans as configuration                                                                                                                         |
| 0010 / 0011 | Monochrome design system / eye logo — **superseded by 0018**                                                                                   |
| 0012        | Next.js (web) + NestJS (API) hybrid monorepo                                                                                                   |
| 0013        | Multi-provider, multi-agent AI; independent architect panel                                                                                    |
| 0014        | Visual designer on the shared edit engine                                                                                                      |
| 0015        | Deterministic rule registry (30 rules)                                                                                                         |
| 0016        | Knowledge base on pgvector (job table + in-process poller, not BullMQ)                                                                         |
| 0017        | Official AWS Architecture Icons + Lucide                                                                                                       |
| 0018        | Contour identity: logo geometry, Schibsted Grotesk (palette superseded by 0021)                                                                |
| 0019        | AI cost accounting from an operator-supplied, dated price table                                                                                |
| 0020        | Single-instance AWS deployment (EC2 + Docker Compose + Caddy)                                                                                  |
| 0021        | **Contour Calm**: cool slate + one azure accent, shapes instead of dots, mobile bottom bar                                                     |
| 0022        | **Streaming chat replies over SSE** (reply only; validation on the complete result; cancel = disconnect)                                       |
| 0023        | **Component pass**: themed `Select` (no native dropdowns), new buttons, card tables, Activity and Settings tabs, knowledge tabs, chat redesign |

## Product decisions (owner-confirmed unless noted)

- **AWS + Terraform only** for V1. Kubernetes is never the default; EKS only with high ops maturity.
- **Refuse instead of default**: unresolved or unknown values block generation; the generator does not guess.
- **`publicly_accessible=true` on RDS** is written only when explicitly specified/approved, with a README warning. The rule SEC-001 still blocks generation when the DB is reachable from the internet (finding is blocking).
- **Prices (hypothesis, set 2026-12-11)**: Community free / 50 AI requests per month; Pro $29 / 600; Team $149 / 3000. Built on an _assumed_ 6,000 input + 1,500 output tokens per request and a $2/$10 per million-token model; worst-case AI cost $1.35 / $16.20 / $81 per plan (≈$7 / $35 with a 60% Haiku / 40% Sonnet mix). Payment fee 3% + $0.30 not verified. **Not financial advice; replace with measured cost per request once live keys are in use.** The monthly allowance counts calls, not cost.
- **Never claim production-readiness without evidence.** No acceptance criterion goes to PASS without passing tests in CI.
- Work through feature branches + PRs; merge to `main` only when the owner agrees. No branch protection is possible on the current plan (private repo).
- Major dependency upgrades postponed deliberately: Next 16 (#106), NestJS 12 (#109), TypeScript 7 (#108), Vitest 5 (#110).
- **Hosting (2026-12-12, owner decision): one EC2 `t4g.small` in Frankfurt running Docker Compose** (Caddy, web, API + knowledge worker, PostgreSQL/pgvector), defined in `infra/` and ADR-0020. About 20.5 USD per month on demand. Rejected for now: Vercel (web only, Hobby is non-commercial), Lightsail 2 GB (about 12 USD, cheaper but outside the AWS account's VPC/IAM), ECS Fargate + RDS + ALB (about 65 to 80 USD), Azure free account (credit lasts 30 days).
- **Mail**: SMTP transport (`nodemailer`), STARTTLS required; provider-agnostic. Amazon SES is the intended provider.
- Language: the user converses in Egyptian Arabic; the product UI is English.

## Open design questions

- Partial generation with variables for unknown values (today: refuse) — evaluation suggests users would prefer it; see `ai-evals.md`.
- `connects_to` support; HTTPS listener (needs `certificate_arn`/TLS policy in the catalog); EKS; autoscaling group.
- Cost-based AI cap in addition to the call-count allowance.
