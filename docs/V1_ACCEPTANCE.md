# Atlas V1 — Acceptance Matrix

**Definition.** V1 is reached when every criterion below passes **and** the integrated journeys in §16 pass end to
end against a production-like deployment. A screen or API existing is not enough: each capability must work with
the others, with real data, real LLM calls, and real external integrations (GitHub, payments, AWS pricing).

**Scope.** AWS + Terraform only. Multi-cloud, OpenTofu/Pulumi/CDK/Bicep, and automatic `terraform apply` are
**out of scope** for V1 unless explicitly approved.

**Approved by:** BeyondStack, 2026-11-30 (expanded from the PRD MVP: includes RAG, billing, teams, Git, plan
execution, cost). Architecture: Next.js web + NestJS API hybrid ([ADR-0012](adr/0012-nextjs-nestjs-hybrid.md));
multi-provider, multi-agent AI ([ADR-0013](adr/0013-multi-provider-multi-agent-ai.md)).

**How to read.** `Verify`: U = unit, I = integration (PostgreSQL), A = API test against NestJS, E = Playwright E2E,
X = test against a real external sandbox (provider API, GitHub test org, payment test mode), M = manual/operational
check with recorded evidence. `Status`: ✅ implemented and tested · 🧪 implemented, not yet tested · 🟡 partially implemented · 🔒 implemented as far as possible, blocked by missing credentials or external access · ❌ not implemented. Status is updated in the same PR
that changes it; a criterion is ✅ only when its test exists and passes in CI.

---

## 1. SaaS foundation, authentication, organizations, teams, RBAC

| ID      | Acceptance criterion                                                                                                                      | Verify  | Status                                                        |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------- |
| AUTH-01 | A user can register, receives a verification email, and can create projects only after verifying.                                         | I, E    | ✅                                                            |
| AUTH-02 | Login rejects wrong passwords and unknown emails with the identical message; 8 failed attempts per email in 15 min are rate-limited.      | I, U    | ✅                                                            |
| AUTH-03 | Password reset never reveals account existence; tokens are single-use, expire in 1 h, and reset revokes all sessions.                     | I, E    | ✅                                                            |
| AUTH-04 | Session tokens are stored only as hashes; expired or revoked sessions are rejected by **both** web and API.                               | I, A    | ✅                                                            |
| AUTH-05 | GitHub and Google OAuth sign-in work; linking never attaches to an unverified account.                                                    | X, E    | ❌                                                            |
| AUTH-06 | A user can list active sessions and revoke any one; the revoked session is rejected on its next request.                                  | I, E    | ❌                                                            |
| AUTH-07 | Production mail is delivered through a real provider; bounce/failure is logged without secrets.                                           | X, M    | ❌                                                            |
| ORG-01  | Every user gets a personal workspace; a user can create TEAM workspaces and switch between workspaces.                                    | I, E    | 🟡 personal only                                              |
| ORG-02  | Non-members receive 404 for every workspace/project URL and API route, by slug or by id.                                                  | I, A, E | 🟡 web + current API routes; re-verified per new route        |
| RBAC-01 | OWNER/ADMIN/MEMBER/VIEWER permissions are enforced server-side on every web action and API route (matrix test covers every route × role). | U, A    | 🟡 shared matrix in web + API; full route × role test pending |
| RBAC-02 | The last OWNER cannot be removed or demoted.                                                                                              | I       | ❌                                                            |

## 2. AI Architecture Engineer — real LLM integration, conversational requirements

| ID    | Acceptance criterion                                                                                                                                                                                                              | Verify | Status                                                                                                                                                                                                                                                         |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI-01 | Provider adapters for **Anthropic Claude, OpenAI, Google Gemini and xAI Grok** make real API calls when their key is configured; a missing key disables that provider with a visible "not configured" state, never a crash.       | U, X   | 🔒 4 adapters + contract tests ✅; live smoke blocked: no provider keys in this environment                                                                                                                                                                    |
| AI-02 | Every model output consumed by the system is validated against a schema; invalid output is retried at most twice with the validation error, then fails safely and is never persisted (test scenario 12).                          | U, I   | ✅                                                                                                                                                                                                                                                             |
| AI-03 | All model calls are server-side; no key or provider response containing secrets reaches the browser bundle or logs.                                                                                                               | U, M   | 🟡 server-only + status without keys; log audit pending                                                                                                                                                                                                        |
| AI-04 | Token usage and cost per call are metered to `usage_events` per organization and checked against plan limits **before** the call.                                                                                                 | I      | ✅ metered per provider; monthly limit enforced before the call (402)                                                                                                                                                                                          |
| AI-05 | Multi-agent orchestration: an analyst agent extracts requirements; ≥2 architect agents on different providers propose independently; a reviewer agent critiques; disagreements are surfaced to the user, never silently resolved. | I      | ✅ analyst; two architects on different providers propose independently (neither sees the other); reviewer on a third provider; disagreements stored and shown, never merged — `apps/api/test/designer.test.ts` (I, scripted providers; live calls: see AI-01) |
| AI-06 | Given the PRD e-commerce prompt, extraction marks user facts `specified`, guesses `inferred` with rationale, and leaves region and data classification `unknown` (test scenario 2–3, recorded fixture + live smoke test).         | I, X   | 🔒 fixture ✅ (I + E); live smoke blocked: no provider keys                                                                                                                                                                                                    |
| AI-07 | Clarification: at most 3 questions per turn, only for critical unknowns, ranked; answers update the IR as `specified`.                                                                                                            | I, E   | ✅                                                                                                                                                                                                                                                             |
| AI-08 | Conversation history persists per project; reloading the page restores the conversation and the current requirements revision.                                                                                                    | I, E   | ✅                                                                                                                                                                                                                                                             |
| AI-09 | Prompt-injection tests (in user text and retrieved documents) cannot change tool use, approvals, or system instructions.                                                                                                          | I      | 🟡 user-text boundary + quote verification ✅; RAG documents pending                                                                                                                                                                                           |
| AI-10 | Responses stream to the UI; a provider timeout or outage falls back to another configured provider or shows a retryable error.                                                                                                    | I, E   | 🟡 provider fallback ✅; streaming pending                                                                                                                                                                                                                     |

## 3. Requirements IR and Architecture IR — provenance and decisions

| ID    | Acceptance criterion                                                                                                                                                              | Verify | Status                                                                                                                                                        |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IR-01 | Requirements IR and Architecture IR schemas enforce provenance invariants (unknown has no value; inferred has rationale; approved/rejected record who/when; AI cannot "specify"). | U      | ✅                                                                                                                                                            |
| IR-02 | Every accepted change creates a new immutable requirements revision / architecture version; previous ones remain readable.                                                        | I      | ✅ requirements revisions + immutable architecture versions (every edit = new version) (I, E)                                                                 |
| IR-03 | Rejecting a recommendation keeps all prior decisions intact (test scenarios 4–5).                                                                                                 | I, E   | ✅ user decisions never overwritten by AI; rejected alternatives excluded on regeneration until reconsidered (I, E)                                           |
| IR-04 | A decision log shows every approval/rejection with user, time, version, and rationale.                                                                                            | I, E   | ✅ decision log: actor, time, version, rationale, comments (I, E)                                                                                             |
| IR-05 | The user can go back to any earlier revision, branch a new version from it, and nothing is overwritten.                                                                           | I, E   | 🟡 architecture: any version can be reopened, branched (edit) or restored as a new version; nothing overwritten (I, E). Requirements revision restore pending |

## 4. Architecture alternatives and approval workflow

| ID     | Acceptance criterion                                                                                                                                                            | Verify | Status                                                                                                                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ALT-01 | For an approved requirements revision, Atlas produces 2–3 alternatives (e.g. ECS Fargate / EKS / EC2) as valid Architecture IR; Kubernetes is never the default recommendation. | I, X   | 🔒 2–3 valid IR alternatives, EKS only with high ops maturity ✅ (U, I, E); live AI narrative smoke blocked: no keys                                                                                               |
| ALT-02 | Each alternative shows overview, components, rationale, pros, cons, cost assumptions, security and operational implications, open questions and confidence.                     | E      | ✅ overview, components, pros/cons, security, rough cost assumptions (labelled not a price), open questions, confidence — `architecture/m4.test.ts`, `designer.test.ts`, E2E-03                                    |
| ALT-03 | Scoring across the 9 dimensions is rule-based; every score links to the rule and inputs; user priority weights re-rank alternatives deterministically.                          | U, E   | ✅ 9 dimensions with rule ids + inputs; priority weights re-rank deterministically (U, I, E)                                                                                                                       |
| ALT-04 | The user can select, modify, reject, or (where valid) combine alternatives; high-impact AI values stay `proposed` until approved (ARCH-008).                                    | I, E   | ✅ select / reject with reason / reconsider / modify → new version / combine whole layers with refusal reasons; proposed values need approval — `designer.test.ts`, `architecture.test.ts`, `requirements.spec.ts` |

## 5. RAG and technical knowledge retrieval

| ID     | Acceptance criterion                                                                                                                                    | Verify | Status |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------ |
| RAG-01 | Ingestion pipeline loads AWS docs, Well-Architected, Terraform AWS provider docs/schemas with source URL, version and date; re-ingestion is idempotent. | I      | ❌     |
| RAG-02 | Retrieval (pgvector) returns cited chunks; answers and findings that use retrieved content show their sources.                                          | I, E   | ❌     |
| RAG-03 | A golden question set reaches ≥ 0.8 recall@5; CI fails on regression.                                                                                   | I      | ❌     |
| RAG-04 | Retrieved text is treated as data; an injected instruction in a document has no effect (see AI-09).                                                     | I      | ❌     |
| RAG-05 | Organizations can upload private documents that are retrievable only within that organization.                                                          | I, A   | ❌     |

## 6. Visual architecture designer and diagram import

| ID     | Acceptance criterion                                                                                                           | Verify | Status                                                                                                                                                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VIS-01 | Any valid Architecture IR renders on a React Flow canvas with VPC/subnet/AZ grouping and catalog node types.                   | U, E   | ✅ React Flow canvas: catalog nodes, VPC → AZ → subnet grouping, network boundaries, dependency highlight — `components/designer/designer.test.ts` (U), `designer.spec.ts` (E)                                                                          |
| VIS-02 | Connections are typed relationships; the canvas refuses connections not allowed by the catalog.                                | U, E   | ✅ typed relationships only; canvas and inspector offer catalog-allowed types, domain rejects others — `designer.test.ts` (U), `edits.test.ts`, `architecture.test.ts` (I), `designer.spec.ts` (E)                                                      |
| VIS-03 | A canvas edit produces a new IR version, validated identically to an API edit (test scenario 6).                               | I, E   | ✅ canvas edits use the shared domain edit engine and the same API endpoint; each save is a new version; findings recalculated — `designer.test.ts` (I + U), `designer.spec.ts` (E)                                                                     |
| VIS-04 | Inspector edits mark values `specified`; undo/redo, save/restore, version history, PNG/SVG export work.                        | E      | ✅ inspector values become specified; unknowns stay unknown; undo/redo of unsaved edits; save/reload; history, compare, restore-as-new-version; PNG/SVG files verified — `designer.spec.ts` (E)                                                         |
| VIS-05 | draw.io import maps recognized AWS shapes; unmapped items become annotations that require review; nothing is created silently. | U, E   | ✅ draw.io XML (plain and compressed) import: AWS shapes mapped, unmapped items and dropped connectors kept as review notes, ARCH-010 blocks approval until reviewed, import summary — `m4.test.ts` (U), `designer.test.ts` (I), `designer.spec.ts` (E) |

## 7. Analysis, deterministic validation, security findings

| ID     | Acceptance criterion                                                                                                                                                                                 | Verify | Status                                                                                                 |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------ |
| VAL-01 | Structural rules ARCH-000…009 and SEC-001 are deterministic (same input → same findings, same order).                                                                                                | U      | ✅                                                                                                     |
| VAL-02 | Security, network, availability, dependency rules (encryption, public S3, IAM wildcards, open SGs, single-AZ data tier, missing NAT, SPOFs) each have positive and negative tests (test scenario 7). | U      | 🟡 SEC-001 only                                                                                        |
| VAL-03 | Findings carry id, resource, severity, rule, explanation, evidence, remediation, blocking, approval-required; blocking findings prevent generation in UI and API.                                    | U, E   | 🟡 findings carry all fields; blocking findings block approval in UI and API (generation itself is M6) |
| VAL-04 | Organizations can enable/disable rules and add policy overrides; changes are audited.                                                                                                                | I      | ❌                                                                                                     |

## 8. AWS Terraform generation

| ID    | Acceptance criterion                                                                                                               | Verify | Status |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------- | ------ | ------ |
| TF-01 | Generation is only possible from an approved architecture version with no blocking findings.                                       | I, E   | ❌     |
| TF-02 | Output is modular (network/compute/data), with variables, outputs, locals, provider + version constraints, and a generated README. | U      | ❌     |
| TF-03 | Identical (IR version, generator version) → byte-identical output (golden tests).                                                  | U      | ❌     |
| TF-04 | Unresolved properties are never invented: generation is refused and names the missing properties (test scenario 8).                | U, I   | ❌     |
| TF-05 | Users can view the code (read-only editor with findings gutter) and download a ZIP that reproduces the tree exactly.               | E      | ❌     |

## 9. fmt, validate, TFLint, Checkov, isolated plan

| ID     | Acceptance criterion                                                                                                                                                                                                                                     | Verify           | Status |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------ |
| RUN-01 | `terraform fmt -check`, `init -backend=false`, `validate`, `tflint`, `checkov` run in an isolated runner with pinned versions, CPU/memory/time limits, no app secrets, and cleanup; results become findings. Invalid Terraform is rejected (scenario 9). | I, M             | ❌     |
| RUN-02 | The runner cannot read application env, other jobs' workspaces, or reach networks other than the provider mirror (isolation test).                                                                                                                       | M, I             | ❌     |
| RUN-03 | `terraform plan` runs only on explicit user action, using user-supplied, short-lived AWS credentials that are never stored; results show creates/updates/replaces/destroys, and destructive actions are highlighted (scenario 11).                       | X, E             | ❌     |
| RUN-04 | There is no code path that runs `terraform apply`.                                                                                                                                                                                                       | U (static check) | ❌     |

## 10. Cost estimation and comparisons

| ID      | Acceptance criterion                                                                                                                                               | Verify | Status |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ------ |
| COST-01 | Each architecture version has a monthly estimate per resource from the AWS Price List API (region-specific), with assumptions, pricing date, and exclusions shown. | I, X   | ❌     |
| COST-02 | Alternatives are compared side by side on cost and the 9 scoring dimensions.                                                                                       | E      | ❌     |
| COST-03 | Usage assumptions (hours, storage, data transfer) are editable and recompute the estimate deterministically.                                                       | U, E   | ❌     |

## 11. GitHub integration

| ID     | Acceptance criterion                                                                                                                                                     | Verify | Status |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ------ |
| GIT-01 | A workspace admin installs the Atlas GitHub App with least-privilege permissions and selects repositories.                                                               | X, E   | ❌     |
| GIT-02 | From an approved generation, a user creates a real branch and pull request containing the Terraform, with a PR body summarizing architecture version, findings and cost. | X      | ❌     |
| GIT-03 | Regenerating after an architecture change updates the same PR branch with a reviewable diff.                                                                             | X      | ❌     |
| GIT-04 | Installation tokens are short-lived, never stored in plaintext, and scoped to the organization.                                                                          | I, M   | ❌     |

## 12. Team workspaces, invitations, permissions, collaboration

| ID      | Acceptance criterion                                                                                 | Verify | Status                                                                    |
| ------- | ---------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------- |
| TEAM-01 | Admins invite by email; invitations are single-use, expire, and grant the chosen role on acceptance. | I, E   | ❌                                                                        |
| TEAM-02 | Admins change roles and remove members; changes take effect on the next request and are audited.     | I, E   | ❌                                                                        |
| TEAM-03 | Project activity shows who changed what; comments on decisions/findings are supported.               | I, E   | 🟡 project activity + comments on decisions; comments on findings pending |
| TEAM-04 | Seat limits come from plan entitlements.                                                             | I      | ❌                                                                        |

## 13. Usage tracking, subscriptions, billing

| ID      | Acceptance criterion                                                                                                                     | Verify | Status                                     |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------ |
| BILL-01 | Plans/entitlements are configuration; code checks entitlements by key.                                                                   | U      | ✅                                         |
| BILL-02 | Usage (projects, AI tokens/cost, runner minutes, seats) is metered per organization and visible to admins.                               | I, E   | 🟡 projects + AI calls/tokens per provider |
| BILL-03 | Checkout, upgrade, downgrade, cancel work in the payment provider's test mode; webhooks are verified and idempotent and update the plan. | X, I   | ❌                                         |
| BILL-04 | Exceeding a limit blocks the action with a clear message and an upgrade path; nothing fails silently.                                    | I, E   | 🟡 active projects + AI monthly allowance  |
| BILL-05 | Invoices/billing history are visible to OWNER/ADMIN only.                                                                                | A, E   | ❌                                         |

## 14. Production security, observability, backups, reliability

| ID     | Acceptance criterion                                                                                                | Verify | Status            |
| ------ | ------------------------------------------------------------------------------------------------------------------- | ------ | ----------------- |
| OPS-01 | CSP, HSTS and security headers on web; CORS/CSRF protections on API; dependency scan in CI with no high/critical.   | U, M   | 🟡 headers, audit |
| OPS-02 | Distributed rate limiting (Redis) holds across ≥2 instances.                                                        | I      | ❌                |
| OPS-03 | Structured logs with request ids across web, API and runner; secrets redacted; error reporting captures exceptions. | U, M   | 🟡 web logger     |
| OPS-04 | Metrics and health/readiness for web, API, runner, DB, queue; alerts on error rate and latency SLOs.                | M      | 🟡 web health     |
| OPS-05 | Automated database backups; a restore drill is performed and documented (RPO ≤ 24 h, RTO ≤ 4 h).                    | M      | ❌                |
| OPS-06 | Security review and cross-tenant fuzzing of every API route finds no leaks.                                         | A, M   | ❌                |
| OPS-07 | Background jobs (AI, ingestion, runner, webhooks) are durable, retried with backoff, and idempotent.                | I      | ❌                |

## 15. Architecture migration (Next.js + NestJS)

| ID     | Acceptance criterion                                                                                            | Verify | Status                   |
| ------ | --------------------------------------------------------------------------------------------------------------- | ------ | ------------------------ |
| MIG-01 | Each migration step keeps every existing test green and has a written rollback in [MIGRATION.md](MIGRATION.md). | CI     | 🟡 steps 1–6 ✅; ongoing |
| MIG-02 | Web and API share one database schema and migration history; no step changes existing data.                     | I      | ✅                       |
| MIG-03 | A session created by the web app is accepted by the API, and revoking it revokes both.                          | A      | ✅                       |

## 16. Integrated end-to-end journeys (all must pass)

| ID     | Journey                                                                                           | Verify                       | Status                                                                                                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E2E-01 | Register → verify → create team → invite member → member accepts with role.                       | E                            | ❌                                                                                                                                                                                                      |
| E2E-02 | Describe the e-commerce system → answer clarification questions → approve requirements.           | E (fixture) + X (live smoke) | 🔒 fixture journey ✅; live smoke blocked: no provider keys                                                                                                                                             |
| E2E-03 | Generate alternatives → compare cost/scores → reject one → select one → edit on canvas → approve. | E                            | 🟡 generate → compare scores and rough cost assumptions → reject → select → resolve values → approve → edit on canvas → re-approve ✅ (E, fixture); AWS Price List cost comparison pending (COST-01/02) |
| E2E-04 | Validation finds a public database → user fixes it on the canvas → finding clears.                | E                            | ❌                                                                                                                                                                                                      |
| E2E-05 | Generate Terraform → runner passes fmt/validate/TFLint/Checkov → download ZIP.                    | E                            | ❌                                                                                                                                                                                                      |
| E2E-06 | Open a GitHub pull request with the generated code and summary.                                   | X                            | ❌                                                                                                                                                                                                      |
| E2E-07 | Run plan with temporary credentials → destructive changes highlighted.                            | X                            | ❌                                                                                                                                                                                                      |
| E2E-08 | Exceed a plan limit → upgrade in payment test mode → limit lifts.                                 | E + X                        | ❌                                                                                                                                                                                                      |
| E2E-09 | Cross-tenant: a user of org B cannot reach any page, API route or file of org A.                  | E, A                         | 🟡 web pages                                                                                                                                                                                            |
| E2E-10 | Existing journeys: register/verify/project CRUD/reset password.                                   | E                            | ✅                                                                                                                                                                                                      |

---

**Totals at this revision:** 89 criteria · 26 ✅ · 0 🧪 · 18 🟡 · 4 🔒 · 41 ❌ (session 6: M3 closed, M4 designer). Counted by script from the table above. Live-provider status (🔒) is kept separate from fixture-based results.
