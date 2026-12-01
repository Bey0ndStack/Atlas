<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/atlas-logo-dark.png">
  <img alt="Atlas by BeyondStack" src="apps/web/public/brand/atlas-logo-light.png" height="56">
</picture>

# Atlas by BeyondStack

**Design smarter. Build confidently.**

Atlas is an AI-powered cloud architecture engineering platform. Engineers describe what they want to
build; Atlas asks the questions that matter, proposes AWS architectures with explained trade-offs, and —
once the user approves — turns the approved architecture into validated Terraform.

> **Status: building toward V1.** Accounts, workspaces, projects, the NestJS API, multi-provider AI (Claude,
> OpenAI, Gemini, Grok), the requirements engine, architecture alternatives, the visual designer, validation rules
> and the knowledge base work today. The real workflow ends at an approved architecture: Terraform generation, plan,
> AWS pricing, Git, payments and teams are not built yet. Live AI calls have not been verified (no provider keys).
> CI: GitHub Actions runs lint, typecheck, unit, integration, build, audit and the Playwright E2E journeys on every
> push; all green on `main`. Definition of done: [`docs/V1_ACCEPTANCE.md`](docs/V1_ACCEPTANCE.md); current state:
> [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

## What works today

| Area                                                                                                                                            | Status                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Registration, login, logout, server-side sessions                                                                                               | ✅ implemented                                                                     |
| Email verification, password reset, change password                                                                                             | ✅ implemented (dev "outbox" mail transport only)                                  |
| Personal workspace (organization), RBAC foundation, tenant isolation                                                                            | ✅ implemented, integration-tested                                                 |
| Projects: create, list, edit, archive/restore, history                                                                                          | ✅ implemented                                                                     |
| Dashboard and settings, dark/light themes                                                                                                       | ✅ implemented                                                                     |
| Plan definitions + active-project entitlement                                                                                                   | ✅ implemented (no payments)                                                       |
| Requirements IR, Architecture IR, resource catalog, structural validator                                                                        | ✅ implemented and used by the API and UI                                          |
| NestJS API sharing sessions and tenant rules with the web app                                                                                   | ✅ implemented                                                                     |
| AI requirements analyst: conversation, structured extraction with provenance, clarification, revisions                                          | ✅ implemented (needs a provider key + model; tested with scripted responses only) |
| Architecture alternatives (ECS Fargate, EC2 Auto Scaling, EKS when justified), explained scores, rough cost assumptions, approval, decision log | ✅ implemented (M3)                                                                |
| Visual designer with versions, compare, restore and draw.io import                                                                              | ✅ implemented (M4)                                                                |
| 30 validation rules (security, network, availability, dependencies), findings, overrides                                                        | ✅ implemented (M5)                                                                |
| Knowledge base with citations (keyword-based retrieval, not semantic)                                                                           | ✅ implemented (M5)                                                                |
| Terraform generation, plan, AWS pricing, Git, payments, teams                                                                                   | ⏳ not built yet: see [`docs/V1_ACCEPTANCE.md`](docs/V1_ACCEPTANCE.md)             |

## Quick start

Requirements: Node.js 22, PostgreSQL 16+ with the pgvector extension (or Docker: `docker compose up -d db`).

```bash
cp .env.example .env            # then set AUTH_SECRET: openssl rand -base64 48
npm ci
npm run db:migrate              # applies ./drizzle SQL migrations
npm run db:seed                 # optional demo workspace: demo@atlas.local
npm run dev                     # web http://localhost:3000 + API :4000 (proxied at /api/v1)
```

Or with Docker: `docker compose up` (Postgres + app with migrations and demo seed).

During development, emails (verification, password reset) are captured at **http://localhost:3000/dev/mailbox**.

## Quality checks

```bash
npm run check                   # lint + typecheck + format + unit tests
npm run test:integration        # needs DATABASE_URL_TEST (a *_test database)
CHROME_PATH=/usr/bin/google-chrome npm run test:e2e   # with `npm run dev` running
```

## Stack

Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 ([design system](docs/DESIGN_SYSTEM.md)) · PostgreSQL · Drizzle ORM ·
Zod · Vitest · Playwright. A modular monolith — see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and the
[ADRs](docs/adr).

## Documentation

[Product vision](docs/PRODUCT_VISION.md) · [PRD](docs/PRD.md) · [Roadmap](docs/ROADMAP.md) ·
[Architecture](docs/ARCHITECTURE.md) · [Design system](docs/DESIGN_SYSTEM.md) · [Data model](docs/DATA_MODEL.md) · [Requirements IR](docs/REQUIREMENTS_IR.md) ·
[Architecture IR](docs/ARCHITECTURE_IR.md) · [AI design](docs/AI_DESIGN.md) · [Terraform generation](docs/TERRAFORM_GENERATION.md) ·
[Security](docs/SECURITY.md) · [Development](docs/DEVELOPMENT.md) · [Deployment](docs/DEPLOYMENT.md) ·
[Contributing](docs/CONTRIBUTING.md) · [Implementation status](docs/IMPLEMENTATION_STATUS.md)

---

© BeyondStack. Proprietary — all rights reserved. Fonts: Schibsted Grotesk and JetBrains Mono, both SIL OFL 1.1.
AWS and Terraform are trademarks of their respective owners.
