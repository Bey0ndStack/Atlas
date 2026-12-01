# Roadmap

Milestones and issues are generated from [`.github/backlog/backlog.mjs`](../.github/backlog/backlog.mjs) and applied to GitHub with `scripts/github/bootstrap.mjs`. This file is regenerated from the same data (`npm run roadmap`), so the two never drift.

Every milestone shares one Definition of Done: merged via PR with green CI (lint, typecheck, unit, integration); docs and IMPLEMENTATION_STATUS updated; acceptance criteria demonstrated.

Legend: ✅ delivered · ⬜ open

## M0 — Product Foundation & Repository Setup

- **Objective:** Establish a reproducible development foundation.
- **Deliverable:** Repository with docs, ADRs, tooling, CI, Docker dev environment.
- **Dependencies:** None.
- **Acceptance:** A new contributor can clone, run `docker compose up` or the documented local steps, and get green checks.

|     | Issue                                                             | Labels                                                   |
| --- | ----------------------------------------------------------------- | -------------------------------------------------------- |
| ✅  | Initialize repository structure and tooling                       | `type:engineering` `priority:critical` `area:devops`     |
| ✅  | Write README, product vision and PRD                              | `type:documentation` `priority:high`                     |
| ✅  | Define system architecture and initial ADRs                       | `type:documentation` `priority:high` `area:architecture` |
| ✅  | Validated environment configuration                               | `type:engineering` `priority:high` `area:security`       |
| ✅  | Automated tests: unit, integration (PostgreSQL), E2E (Playwright) | `type:engineering` `priority:high`                       |
| ⬜  | CI pipeline                                                       | `type:engineering` `priority:high` `area:devops`         |
| ✅  | Docker development environment                                    | `type:engineering` `priority:medium` `area:devops`       |
| ⬜  | Branch protection and commit conventions                          | `type:engineering` `priority:medium` `area:devops`       |
| ⬜  | Run E2E in CI                                                     | `type:engineering` `priority:medium` `area:devops`       |
| ✅  | Next.js + NestJS monorepo migration (ADR-0012)                    | `type:engineering` `priority:critical` `area:devops`     |

## M1 — SaaS Application Shell

- **Objective:** Authenticated users can create and manage projects in an isolated workspace.
- **Deliverable:** Working app: auth, dashboard, projects, settings, design system, tenant isolation.
- **Dependencies:** M0.
- **Acceptance:** Register → verify → create/edit/archive project works end to end; cross-tenant access is impossible and tested.

|     | Issue                                                                      | Labels                                                            |
| --- | -------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| ✅  | Database schema and migrations (identity, tenancy, projects, audit, usage) | `type:engineering` `priority:critical` `area:backend`             |
| ✅  | Design system foundation (superseded by the monochrome design system)      | `type:feature` `priority:high` `area:frontend`                    |
| ✅  | Monochrome design system, Atlas logo and redesign of all screens           | `type:feature` `priority:high` `area:frontend`                    |
| ✅  | Registration, login, logout with server-side sessions                      | `type:feature` `priority:critical` `area:backend` `area:security` |
| ✅  | Email verification                                                         | `type:feature` `priority:high` `area:backend`                     |
| ✅  | Password reset and change password                                         | `type:feature` `priority:high` `area:security`                    |
| ✅  | Personal workspace (organization) and RBAC foundation                      | `type:feature` `priority:critical` `area:backend` `area:security` |
| ✅  | Project management: create, list, view, edit, archive, restore             | `type:feature` `priority:critical` `area:frontend` `area:backend` |
| ✅  | Project history (activity log)                                             | `type:feature` `priority:medium` `area:backend`                   |
| ✅  | Dashboard (workspace overview)                                             | `type:feature` `priority:high` `area:frontend`                    |
| ✅  | Settings: profile, password, plan & usage                                  | `type:feature` `priority:medium` `area:frontend`                  |
| ✅  | Plan definitions and entitlement checks                                    | `type:engineering` `priority:medium` `area:billing`               |
| ⬜  | Production mail transport                                                  | `type:feature` `priority:high` `area:backend`                     |
| ⬜  | Shared rate-limit store (Redis)                                            | `type:engineering` `priority:medium` `area:security`              |
| ⬜  | Active session management UI                                               | `type:feature` `priority:low` `area:security`                     |
| ⬜  | OAuth sign-in (GitHub, Google)                                             | `type:feature` `priority:low` `area:security`                     |
| ⬜  | Accessibility audit of the app shell                                       | `type:engineering` `priority:medium` `area:frontend`              |

## M2 — Requirements Intelligence Engine

- **Objective:** Understand what users actually need before proposing infrastructure.
- **Deliverable:** Conversation UI producing a versioned, validated Requirements IR with explicit unknowns and clarification questions.
- **Dependencies:** M1; Requirements IR v0 schema.
- **Acceptance:** The PRD e-commerce prompt yields a Requirements IR whose user facts are `specified`, gaps are `unknown`, and critical gaps produce questions.

|     | Issue                                                                       | Labels                                                               |
| --- | --------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| ✅  | Requirements IR v0 schema with provenance and missing-information detection | `type:engineering` `priority:critical` `area:ai` `area:architecture` |
| ✅  | Provider-agnostic LLM abstraction                                           | `type:engineering` `priority:critical` `area:ai`                     |
| ✅  | Persist conversations and requirements revisions                            | `type:engineering` `priority:high` `area:backend`                    |
| ✅  | Structured requirements extraction                                          | `type:feature` `priority:critical` `area:ai`                         |
| ✅  | Contextual clarification questions                                          | `type:feature` `priority:high` `area:ai`                             |
| ✅  | Requirements chat UI                                                        | `type:feature` `priority:high` `area:frontend` `area:ai`             |
| ✅  | Accept / reject / edit inferred requirements                                | `type:feature` `priority:high` `area:frontend`                       |
| ✅  | AI usage metering and per-plan limits                                       | `type:engineering` `priority:medium` `area:billing` `area:ai`        |
| ✅  | LLM structured-output contract tests                                        | `type:engineering` `priority:high` `area:ai`                         |
| ⬜  | Prompt-injection hardening for user and retrieved content                   | `type:engineering` `priority:high` `area:security` `area:ai`         |
| ⬜  | Live provider smoke tests for Claude, OpenAI, Gemini and Grok               | `type:engineering` `priority:high` `area:ai`                         |
| ⬜  | Stream AI responses to the UI                                               | `type:feature` `priority:medium` `area:ai` `area:frontend`           |

## M3 — AI Architecture Engineer

- **Objective:** Turn approved requirements into explainable AWS architecture alternatives.
- **Deliverable:** 2–3 alternatives per project as Architecture IR, with explained scoring, trade-offs and an approve/reject workflow.
- **Dependencies:** M2; Architecture IR v0; resource catalog.
- **Acceptance:** Every alternative validates structurally; scores show their basis; rejecting an alternative preserves history.

|     | Issue                                                                    | Labels                                                            |
| --- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| ✅  | Architecture IR v0 schema, MVP resource catalog and structural validator | `type:engineering` `priority:critical` `area:architecture`        |
| ✅  | Persist architecture versions                                            | `type:engineering` `priority:high` `area:backend`                 |
| ✅  | Architecture pattern library                                             | `type:feature` `priority:high` `area:architecture`                |
| ✅  | Requirements → Architecture transformation                               | `type:feature` `priority:critical` `area:ai` `area:architecture`  |
| ✅  | Alternative generation and comparison                                    | `type:feature` `priority:high` `area:ai`                          |
| ✅  | Explainable scoring                                                      | `type:feature` `priority:high` `area:architecture`                |
| ✅  | Approval workflow and decision provenance                                | `type:feature` `priority:critical` `area:frontend` `area:backend` |
| ✅  | Independent architect panel and combined alternatives                    | `type:feature` `priority:medium` `area:ai` `area:architecture`    |
| ✅  | Architect panel and reviewer agents for alternatives                     | `type:feature` `priority:critical` `area:ai` `area:architecture`  |

## M4 — Visual Architecture Designer

- **Objective:** Make architectures visible and editable on a canvas synchronized with Architecture IR.
- **Deliverable:** React Flow designer with typed connections, inspector, undo/redo, versions, PNG/SVG export.
- **Dependencies:** M3.
- **Acceptance:** A canvas edit produces a new IR version that passes or fails validation identically to an API edit.

|     | Issue                                      | Labels                                                                 |
| --- | ------------------------------------------ | ---------------------------------------------------------------------- |
| ✅  | React Flow canvas with AWS resource nodes  | `type:feature` `priority:critical` `area:frontend`                     |
| ✅  | Typed connections                          | `type:feature` `priority:critical` `area:frontend` `area:architecture` |
| ✅  | Properties inspector                       | `type:feature` `priority:high` `area:frontend`                         |
| ✅  | Canvas ↔ IR synchronization and versioning | `type:engineering` `priority:critical` `area:frontend` `area:backend`  |
| ✅  | Undo/redo, save/restore, version history   | `type:feature` `priority:high` `area:frontend`                         |
| ✅  | Export PNG and SVG                         | `type:feature` `priority:medium` `area:frontend`                       |
| ✅  | draw.io import foundation                  | `type:feature` `priority:low` `area:frontend`                          |

## M5 — Architecture Validation & Knowledge Engine

- **Objective:** Identify architecture issues and explain them with evidence.
- **Deliverable:** Rules engine (security, network, availability, dependency), findings UI, RAG pipeline with versioned sources.
- **Dependencies:** M3; pgvector.
- **Acceptance:** Public database, single-AZ data tier and missing encryption are detected with evidence and remediation.

|     | Issue                                                                  | Labels                                                          |
| --- | ---------------------------------------------------------------------- | --------------------------------------------------------------- |
| ✅  | Rules engine with rule metadata                                        | `type:engineering` `priority:critical` `area:architecture`      |
| ✅  | Security rules                                                         | `type:feature` `priority:high` `area:security`                  |
| ✅  | Network and availability rules                                         | `type:feature` `priority:high` `area:architecture`              |
| ✅  | Findings UI                                                            | `type:feature` `priority:high` `area:frontend`                  |
| ✅  | Organization rule settings and finding overrides                       | `type:feature` `priority:high` `area:security`                  |
| ✅  | RAG ingestion pipeline with versioned sources                          | `type:engineering` `priority:high` `area:ai`                    |
| ✅  | Private organization knowledge                                         | `type:feature` `priority:high` `area:ai` `area:security`        |
| ✅  | Retrieval evaluation                                                   | `type:engineering` `priority:medium` `area:ai`                  |
| ✅  | Official AWS Architecture Icons and one UI icon set                    | `type:feature` `priority:medium` `area:frontend`                |
| ⬜  | Ingest Well-Architected and docs.aws.amazon.com pages                  | `type:engineering` `priority:high` `area:ai`                    |
| ⬜  | Terraform AWS provider schema ingestion                                | `type:engineering` `priority:medium` `area:ai` `area:terraform` |
| ⬜  | Semantic embeddings: live verification and re-evaluation               | `type:engineering` `priority:high` `area:ai`                    |
| ⬜  | Accessibility audit of designer, findings, rules and knowledge screens | `type:engineering` `priority:medium` `area:frontend`            |
| ✅  | M5.1: truthful lifecycle and product claims                            | `type:bug` `priority:high` `area:frontend`                      |
| ⬜  | M5.1: close post-M5 audit gaps                                         | `type:engineering` `priority:high` `area:ai`                    |
| ✅  | M5.1: publish the repository and get CI green                          | `type:engineering` `priority:critical` `area:devops`            |
| ⬜  | M5.1: test stored-findings and rule-change staleness (VAL-08)          | `type:engineering` `priority:high` `area:architecture`          |
| ⬜  | M5.1: per-organization private document limit                          | `type:engineering` `priority:high` `area:backend`               |
| ⬜  | M5.1: meter hosted embedding usage and enforce a limit                 | `type:engineering` `priority:high` `area:ai`                    |
| ⬜  | M5.1: monetary cost accounting for AI usage (AI-04)                    | `type:engineering` `priority:high` `area:billing`               |
| ⬜  | M5.1: independently authored RAG evaluation set (RAG-03)               | `type:engineering` `priority:high` `area:ai`                    |

## M6 — Terraform Generation Engine

- **Objective:** Convert approved architecture into deterministic, validated Terraform.
- **Deliverable:** Template-based HCL generator for the MVP catalog, isolated runner with fmt/init/validate/TFLint/Checkov, ZIP export.
- **Dependencies:** M3, M5.
- **Acceptance:** Identical approved IR + generator version → byte-identical output; unresolved properties block generation; invalid Terraform is rejected.

|     | Issue                                                | Labels                                                                  |
| --- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| ⬜  | Template-based HCL generator for the MVP catalog     | `type:feature` `priority:critical` `area:terraform`                     |
| ⬜  | Isolated Terraform runner                            | `type:engineering` `priority:critical` `area:terraform` `area:security` |
| ⬜  | fmt / init / validate / TFLint / Checkov integration | `type:feature` `priority:high` `area:terraform`                         |
| ⬜  | Code viewer (Monaco) and generated README            | `type:feature` `priority:medium` `area:frontend`                        |
| ⬜  | ZIP export                                           | `type:feature` `priority:high` `area:terraform`                         |
| ⬜  | Cost estimation with the AWS Price List API          | `type:feature` `priority:high` `area:architecture` `area:billing`       |
| ⬜  | Isolated terraform plan with temporary credentials   | `type:feature` `priority:high` `area:terraform` `area:security`         |

## M7 — Git Integrations & Developer Workflow

- **Objective:** Deliver reviewed infrastructure changes through Git.
- **Deliverable:** GitHub App install, branch + PR creation with diff and validation report.
- **Dependencies:** M6.
- **Acceptance:** A user opens a PR with generated Terraform and a validation summary from Atlas.

|     | Issue                                                  | Labels                                           |
| --- | ------------------------------------------------------ | ------------------------------------------------ |
| ⬜  | GitHub App installation and repository selection       | `type:feature` `priority:high` `area:backend`    |
| ⬜  | Branch + pull request creation with validation summary | `type:feature` `priority:high` `area:backend`    |
| ⬜  | Git provider abstraction (GitLab/Bitbucket later)      | `type:engineering` `priority:low` `area:backend` |

## M8 — SaaS Monetization & Team Features

- **Objective:** Make Atlas commercially usable.
- **Deliverable:** Entitlement enforcement, usage limits, payment abstraction, team workspaces, invitations, roles.
- **Dependencies:** M1 entitlements foundation; market validation before a payment provider is chosen.
- **Acceptance:** Plans change limits without code changes; teams can invite members with roles.

|     | Issue                                              | Labels                                                          |
| --- | -------------------------------------------------- | --------------------------------------------------------------- |
| ⬜  | Team workspaces, invitations and role management   | `type:feature` `priority:high` `area:backend` `area:frontend`   |
| ⬜  | Payment provider abstraction                       | `type:engineering` `priority:medium` `area:billing`             |
| ⬜  | Pricing page and billing dashboard                 | `type:feature` `priority:medium` `area:billing` `area:frontend` |
| ⬜  | Usage analytics                                    | `type:feature` `priority:low` `area:billing`                    |
| ⬜  | Payment provider checkout and webhooks (test mode) | `type:feature` `priority:high` `area:billing`                   |

## M9 — Beta, Reliability & Enterprise Preparation

- **Objective:** Prepare for external users and early customers.
- **Deliverable:** E2E coverage, monitoring, error reporting, backups, onboarding, release process.
- **Dependencies:** M1–M6.
- **Acceptance:** A controlled beta can run with monitoring, documented recovery and a release process.

|     | Issue                                                                     | Labels                                                 |
| --- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| ⬜  | Monitoring, structured logging and error reporting                        | `type:engineering` `priority:high` `area:devops`       |
| ⬜  | Backup and recovery documentation and drill                               | `type:documentation` `priority:high` `area:devops`     |
| ⬜  | Security review and multi-tenant isolation testing                        | `type:engineering` `priority:critical` `area:security` |
| ⬜  | Onboarding flow and product analytics                                     | `type:feature` `priority:medium` `area:frontend`       |
| ⬜  | Deployment guide and release process                                      | `type:documentation` `priority:high` `area:devops`     |
| ⬜  | Move remaining domain writes behind the API where it simplifies ownership | `type:engineering` `priority:low` `area:backend`       |
| ⬜  | Upgrade: Next.js 15 → 16                                                  | `type:engineering` `priority:medium` `area:frontend`   |
| ⬜  | Upgrade: @types/bcryptjs 2 → 3 (or remove it)                             | `type:engineering` `priority:low` `area:backend`       |
| ⬜  | Upgrade: TypeScript 5.9 → 7                                               | `type:engineering` `priority:medium` `area:devops`     |
| ⬜  | Upgrade: NestJS 11 → 12                                                   | `type:engineering` `priority:medium` `area:backend`    |
| ⬜  | Upgrade: Vitest 4 → 5                                                     | `type:engineering` `priority:medium` `area:devops`     |
