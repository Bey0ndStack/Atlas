<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/atlas-logo-color-dark-tight.svg">
  <img alt="Atlas by BeyondStack" src="public/brand/atlas-logo-color-light-tight.svg" height="56">
</picture>

# Atlas by BeyondStack

**Design smarter. Build confidently.**

Atlas is an AI-powered cloud architecture engineering platform. Engineers describe what they want to
build; Atlas asks the questions that matter, proposes AWS architectures with explained trade-offs, and —
once the user approves — turns the approved architecture into validated Terraform.

> **Status: early foundation (v0.1).** Accounts, workspaces, projects, and the Requirements/Architecture IR
> schemas with a deterministic validator are implemented. The AI Architecture Engineer, visual designer and
> Terraform generator are **not implemented yet**. See [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

## What works today

| Area                                                                           | Status                                                |
| ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Registration, login, logout, server-side sessions                              | ✅ implemented                                        |
| Email verification, password reset, change password                            | ✅ implemented (dev "outbox" mail transport only)     |
| Personal workspace (organization), RBAC foundation, tenant isolation           | ✅ implemented, integration-tested                    |
| Projects: create, list, edit, archive/restore, history                         | ✅ implemented                                        |
| Dashboard and settings, dark/light themes                                      | ✅ implemented                                        |
| Plan definitions + active-project entitlement                                  | ✅ implemented (no payments)                          |
| Requirements IR v0, Architecture IR v0, resource catalog, structural validator | ✅ implemented as a library (not yet wired to UI)     |
| AI requirements chat, alternatives, canvas, Terraform, Git                     | ⏳ planned — see [`docs/ROADMAP.md`](docs/ROADMAP.md) |

## Quick start

Requirements: Node.js 22, PostgreSQL 16+ (or Docker).

```bash
cp .env.example .env            # then set AUTH_SECRET: openssl rand -base64 48
npm ci
npm run db:migrate              # applies ./drizzle SQL migrations
npm run db:seed                 # optional demo workspace: demo@atlas.local
npm run dev                     # http://localhost:3000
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

© BeyondStack. Proprietary — all rights reserved. Fonts: Instrument Sans, JetBrains Mono and Recursive (logo wordmark), all SIL OFL 1.1.
AWS and Terraform are trademarks of their respective owners.
