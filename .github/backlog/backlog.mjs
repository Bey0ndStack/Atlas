// Source of truth for GitHub labels, milestones and the issue backlog.
// Applied idempotently by scripts/github/bootstrap.mjs. Edit here, re-run the script.
// `done: true` issues are created and then closed, with a reference to the delivering commit/PR.

export const labels = [
  ["type:feature", "1f6feb", "User-facing capability"],
  ["type:bug", "d73a4a", "Something is broken"],
  ["type:engineering", "6c8cff", "Internal engineering work"],
  ["type:documentation", "0b8f82", "Docs, ADRs, guides"],
  ["priority:critical", "b60205", "Blocks the milestone"],
  ["priority:high", "d93f0b", "Needed for the milestone"],
  ["priority:medium", "fbca04", "Important, can slip"],
  ["priority:low", "c2e0c6", "Nice to have"],
  ["area:frontend", "33d6c5", ""],
  ["area:backend", "151c2e", ""],
  ["area:ai", "8250df", ""],
  ["area:architecture", "3f5fe0", "Architecture IR, catalog, alternatives"],
  ["area:terraform", "5c4ee5", ""],
  ["area:security", "b42318", ""],
  ["area:devops", "475569", ""],
  ["area:billing", "067647", ""],
];

const DOD =
  "Definition of Done: code merged to main via PR; lint, typecheck, unit and integration tests green in CI; docs and docs/IMPLEMENTATION_STATUS.md updated; acceptance criteria demonstrated.";

export const milestones = [
  {
    title: "M0 — Product Foundation & Repository Setup",
    objective: "Establish a reproducible development foundation.",
    deliverable: "Repository with docs, ADRs, tooling, CI, Docker dev environment.",
    dependencies: "None.",
    acceptance:
      "A new contributor can clone, run `docker compose up` or the documented local steps, and get green checks.",
  },
  {
    title: "M1 — SaaS Application Shell",
    objective: "Authenticated users can create and manage projects in an isolated workspace.",
    deliverable: "Working app: auth, dashboard, projects, settings, design system, tenant isolation.",
    dependencies: "M0.",
    acceptance:
      "Register → verify → create/edit/archive project works end to end; cross-tenant access is impossible and tested.",
  },
  {
    title: "M2 — Requirements Intelligence Engine",
    objective: "Understand what users actually need before proposing infrastructure.",
    deliverable:
      "Conversation UI producing a versioned, validated Requirements IR with explicit unknowns and clarification questions.",
    dependencies: "M1; Requirements IR v0 schema.",
    acceptance:
      "The PRD e-commerce prompt yields a Requirements IR whose user facts are `specified`, gaps are `unknown`, and critical gaps produce questions.",
  },
  {
    title: "M3 — AI Architecture Engineer",
    objective: "Turn approved requirements into explainable AWS architecture alternatives.",
    deliverable:
      "2–3 alternatives per project as Architecture IR, with explained scoring, trade-offs and an approve/reject workflow.",
    dependencies: "M2; Architecture IR v0; resource catalog.",
    acceptance:
      "Every alternative validates structurally; scores show their basis; rejecting an alternative preserves history.",
  },
  {
    title: "M4 — Visual Architecture Designer",
    objective: "Make architectures visible and editable on a canvas synchronized with Architecture IR.",
    deliverable:
      "React Flow designer with typed connections, inspector, undo/redo, versions, PNG/SVG export.",
    dependencies: "M3.",
    acceptance:
      "A canvas edit produces a new IR version that passes or fails validation identically to an API edit.",
  },
  {
    title: "M5 — Architecture Validation & Knowledge Engine",
    objective: "Identify architecture issues and explain them with evidence.",
    deliverable:
      "Rules engine (security, network, availability, dependency), findings UI, RAG pipeline with versioned sources.",
    dependencies: "M3; pgvector.",
    acceptance:
      "Public database, single-AZ data tier and missing encryption are detected with evidence and remediation.",
  },
  {
    title: "M6 — Terraform Generation Engine",
    objective: "Convert approved architecture into deterministic, validated Terraform.",
    deliverable:
      "Template-based HCL generator for the MVP catalog, isolated runner with fmt/init/validate/TFLint/Checkov, ZIP export.",
    dependencies: "M3, M5.",
    acceptance:
      "Identical approved IR + generator version → byte-identical output; unresolved properties block generation; invalid Terraform is rejected.",
  },
  {
    title: "M7 — Git Integrations & Developer Workflow",
    objective: "Deliver reviewed infrastructure changes through Git.",
    deliverable: "GitHub App install, branch + PR creation with diff and validation report.",
    dependencies: "M6.",
    acceptance: "A user opens a PR with generated Terraform and a validation summary from Atlas.",
  },
  {
    title: "M8 — SaaS Monetization & Team Features",
    objective: "Make Atlas commercially usable.",
    deliverable:
      "Entitlement enforcement, usage limits, payment abstraction, team workspaces, invitations, roles.",
    dependencies: "M1 entitlements foundation; market validation before a payment provider is chosen.",
    acceptance: "Plans change limits without code changes; teams can invite members with roles.",
  },
  {
    title: "M9 — Beta, Reliability & Enterprise Preparation",
    objective: "Prepare for external users and early customers.",
    deliverable: "E2E coverage, monitoring, error reporting, backups, onboarding, release process.",
    dependencies: "M1–M6.",
    acceptance: "A controlled beta can run with monitoring, documented recovery and a release process.",
  },
].map((m) => ({
  ...m,
  description: [
    `Objective: ${m.objective}`,
    `Deliverable: ${m.deliverable}`,
    `Dependencies: ${m.dependencies}`,
    `Acceptance: ${m.acceptance}`,
    DOD,
    "Scope & issue list: docs/ROADMAP.md",
  ].join("\n\n"),
}));

const M = Object.fromEntries(milestones.map((m, i) => [i, m.title]));

/** i(milestoneIndex, title, labels[], scope, acceptanceCriteria[], extra) */
const i = (m, title, labels, scope, ac, extra = {}) => ({
  milestone: M[m],
  title,
  labels,
  scope,
  ac,
  ...extra,
});
const DONE = { done: true };

export const issues = [
  // ── M0 ──────────────────────────────────────────────────────────────────
  i(
    0,
    "Initialize repository structure and tooling",
    ["type:engineering", "priority:critical", "area:devops"],
    "Next.js + TypeScript strict, npm, ESLint, Prettier, .editorconfig, .gitignore, .npmrc.",
    ["`npm ci && npm run check` succeeds on a clean clone"],
    DONE,
  ),
  i(
    0,
    "Write README, product vision and PRD",
    ["type:documentation", "priority:high"],
    "README, docs/PRODUCT_VISION.md, docs/PRD.md.",
    ["Docs describe implemented vs planned functionality truthfully"],
    DONE,
  ),
  i(
    0,
    "Define system architecture and initial ADRs",
    ["type:documentation", "priority:high", "area:architecture"],
    "docs/ARCHITECTURE.md and ADRs 0001–0009.",
    ["Each major technical decision has an ADR with context and consequences"],
    DONE,
  ),
  i(
    0,
    "Validated environment configuration",
    ["type:engineering", "priority:high", "area:security"],
    "Zod-validated server env, .env.example, refuse dev-only settings in production.",
    ["App fails fast with a readable error on invalid env", "No secrets committed"],
    DONE,
  ),
  i(
    0,
    "Automated tests: unit, integration (PostgreSQL), E2E (Playwright)",
    ["type:engineering", "priority:high"],
    "Vitest projects for unit and integration; Playwright journey test.",
    ["Integration tests run against a dedicated test database and refuse non-test URLs"],
    DONE,
  ),
  i(
    0,
    "CI pipeline",
    ["type:engineering", "priority:high", "area:devops"],
    "GitHub Actions: lint, typecheck, format, unit, build, integration with Postgres service, migration drift check, npm audit; Dependabot.",
    ["CI runs on PRs and main"],
    DONE,
  ),
  i(
    0,
    "Docker development environment",
    ["type:engineering", "priority:medium", "area:devops"],
    "Multi-stage Dockerfile, compose with Postgres (pgvector image), optional Redis profile, health checks.",
    ["`docker compose up` serves the app with a seeded demo workspace"],
    DONE,
  ),
  i(
    0,
    "Branch protection and commit conventions",
    ["type:engineering", "priority:medium", "area:devops"],
    "Protect main (require CI + 1 review) if the org permits; conventional commits documented in CONTRIBUTING.",
    ["main requires passing CI before merge"],
  ),
  i(
    0,
    "Run E2E in CI",
    ["type:engineering", "priority:medium", "area:devops"],
    "Add a CI job that starts the app against Postgres and runs Playwright.",
    ["E2E job green on PRs; traces uploaded on failure"],
  ),

  // ── M1 ──────────────────────────────────────────────────────────────────
  i(
    1,
    "Database schema and migrations (identity, tenancy, projects, audit, usage)",
    ["type:engineering", "priority:critical", "area:backend"],
    "Drizzle schema + committed SQL migrations.",
    ["Migrations apply on a clean database", "Foreign keys and unique constraints enforce integrity"],
    DONE,
  ),
  i(
    1,
    "Design system foundation (superseded by the monochrome design system)",
    ["type:feature", "priority:high", "area:frontend"],
    "Semantic tokens over brand palette, Instrument Sans + JetBrains Mono, UI primitives.",
    ["Both themes meet WCAG AA contrast for text", "Theme choice persists without flash"],
    DONE,
  ),
  i(
    1,
    "Monochrome design system, Atlas logo and redesign of all screens",
    ["type:feature", "priority:high", "area:frontend"],
    "--atlas-* tokens, outlined Atlas logo assets, badges, segmented stepper, tables; desktop + mobile; ADR-0010.",
    [
      "No hardcoded hex in components",
      "Color only in status dots and the brand accent",
      "Desktop (1440) and mobile (390) screenshots reviewed",
    ],
    DONE,
  ),
  i(
    1,
    "Registration, login, logout with server-side sessions",
    ["type:feature", "priority:critical", "area:backend", "area:security"],
    "bcrypt passwords, hashed session tokens in httpOnly cookies, sliding expiry.",
    [
      "Unknown email and wrong password return the same error",
      "Session tokens are never stored in plaintext",
    ],
    DONE,
  ),
  i(
    1,
    "Email verification",
    ["type:feature", "priority:high", "area:backend"],
    "Single-use hashed tokens, POST confirmation, resend with rate limit; project creation requires verification.",
    ["Tokens expire after 24h and cannot be reused"],
    DONE,
  ),
  i(
    1,
    "Password reset and change password",
    ["type:feature", "priority:high", "area:security"],
    "Non-enumerating reset request, 1h single-use token, all sessions revoked on reset/change.",
    ["Older reset links are invalidated when a new one is issued"],
    DONE,
  ),
  i(
    1,
    "Personal workspace (organization) and RBAC foundation",
    ["type:feature", "priority:critical", "area:backend", "area:security"],
    "Organization per user, memberships with OWNER/ADMIN/MEMBER/VIEWER, permission matrix.",
    ["Non-members get 404, not 403", "Viewers cannot mutate"],
    DONE,
  ),
  i(
    1,
    "Project management: create, list, view, edit, archive, restore",
    ["type:feature", "priority:critical", "area:frontend", "area:backend"],
    "Tenant-scoped project service and pages.",
    [
      "Cross-tenant access by slug or id is impossible (integration-tested)",
      "Archived projects are read-only",
    ],
    DONE,
  ),
  i(
    1,
    "Project history (activity log)",
    ["type:feature", "priority:medium", "area:backend"],
    "Append-only activity events shown on overview and project pages.",
    ["Create/update/archive/restore are recorded with actor and changed fields"],
    DONE,
  ),
  i(
    1,
    "Dashboard (workspace overview)",
    ["type:feature", "priority:high", "area:frontend"],
    "Counts, recent projects, activity, lifecycle explanation.",
    ["Empty, loading and populated states exist"],
    DONE,
  ),
  i(
    1,
    "Settings: profile, password, plan & usage",
    ["type:feature", "priority:medium", "area:frontend"],
    "Profile and password forms; plan/limits display.",
    ["Changing password revokes other sessions"],
    DONE,
  ),
  i(
    1,
    "Plan definitions and entitlement checks",
    ["type:engineering", "priority:medium", "area:billing"],
    "Plans as configuration; active-project limit enforced server-side.",
    ["Limits are read by key; no plan-name conditionals outside plans.ts"],
    DONE,
  ),
  i(
    1,
    "Production mail transport",
    ["type:feature", "priority:high", "area:backend"],
    "Implement SMTP or provider (e.g. SES/Resend) transport behind the mailer interface; templates; bounce handling later.",
    [
      "Production refuses to start without a configured transport",
      "Mail failures are logged without secrets",
    ],
  ),
  i(
    1,
    "Shared rate-limit store (Redis)",
    ["type:engineering", "priority:medium", "area:security"],
    "Replace in-memory limiter with Redis for multi-instance deployments.",
    ["Limits hold across two app instances"],
  ),
  i(
    1,
    "Active session management UI",
    ["type:feature", "priority:low", "area:security"],
    "List sessions (device, last seen) and revoke individually.",
    ["A revoked session is rejected on next request"],
  ),
  i(
    1,
    "OAuth sign-in (GitHub, Google)",
    ["type:feature", "priority:low", "area:security"],
    "Use oauth_accounts table; account linking rules for verified emails.",
    ["Linking never merges into an unverified account"],
  ),
  i(
    1,
    "Accessibility audit of the app shell",
    ["type:engineering", "priority:medium", "area:frontend"],
    "axe checks in Playwright; keyboard navigation; focus states.",
    ["No serious/critical axe violations on core pages"],
  ),

  // ── M2 ──────────────────────────────────────────────────────────────────
  i(
    2,
    "Requirements IR v0 schema with provenance and missing-information detection",
    ["type:engineering", "priority:critical", "area:ai", "area:architecture"],
    "Zod schema, decision states, critical-requirement detection.",
    ["`unknown` values cannot carry a value", "AI cannot mark a value `specified`"],
    DONE,
  ),
  i(
    2,
    "Provider-agnostic LLM abstraction",
    ["type:engineering", "priority:critical", "area:ai"],
    "Server-only client interface: structured output with JSON Schema, tool calling, streaming, retries, timeouts, model config per task, token metering into usage_events.",
    ["Swapping provider needs no domain-code change", "Keys never reach the client bundle"],
    DONE,
  ),
  i(
    2,
    "Persist conversations and requirements revisions",
    ["type:engineering", "priority:high", "area:backend"],
    "Tables for conversations, messages, requirements_ir revisions (JSONB + schemaVersion), tenant-scoped.",
    ["Every accepted change creates a new revision; previous revisions are readable"],
    DONE,
  ),
  i(
    2,
    "Structured requirements extraction",
    ["type:feature", "priority:critical", "area:ai"],
    "LLM extracts facts into Requirements IR; output validated by schema; user statements → specified, model guesses → inferred with rationale.",
    [
      "Schema-violating model output is rejected and retried safely, never persisted",
      "PRD e-commerce prompt test passes",
    ],
    DONE,
  ),
  i(
    2,
    "Contextual clarification questions",
    ["type:feature", "priority:high", "area:ai"],
    "Generate questions only for critical unknowns, ranked; record answers as specified.",
    ["No more than 3 questions per turn", "Answered questions update the IR and close"],
    DONE,
  ),
  i(
    2,
    "Requirements chat UI",
    ["type:feature", "priority:high", "area:frontend", "area:ai"],
    "Streaming chat in the project workspace; side panel shows the live Requirements IR with state badges.",
    ["User can see which facts are theirs vs inferred vs unknown"],
    DONE,
  ),
  i(
    2,
    "Accept / reject / edit inferred requirements",
    ["type:feature", "priority:high", "area:frontend"],
    "Inline controls on inferred values; approvals recorded with user and time.",
    ["Rejected inferences are not reused silently"],
    DONE,
  ),
  i(
    2,
    "AI usage metering and per-plan limits",
    ["type:engineering", "priority:medium", "area:billing", "area:ai"],
    "Count messages/tokens per org; enforce aiMessagesPerMonth.",
    ["Exceeding the limit returns a clear message, not an error"],
    DONE,
  ),
  i(
    2,
    "LLM structured-output contract tests",
    ["type:engineering", "priority:high", "area:ai"],
    "Recorded fixtures for valid/invalid model responses.",
    ["Invalid JSON, wrong enum, and extra fields are all handled safely"],
    DONE,
  ),
  i(
    2,
    "Prompt-injection hardening for user and retrieved content",
    ["type:engineering", "priority:high", "area:security", "area:ai"],
    "Separate instructions from data; tool allow-list; output validation.",
    ["Injected instructions in user text cannot change system behavior in tests"],
  ),

  // ── M3 ──────────────────────────────────────────────────────────────────
  i(
    3,
    "Architecture IR v0 schema, MVP resource catalog and structural validator",
    ["type:engineering", "priority:critical", "area:architecture"],
    "Typed resources, typed relationships, placement, deterministic findings (ARCH-000…009, SEC-001).",
    ["Reference architecture validates clean", "Same input → identical findings"],
    DONE,
  ),
  i(
    3,
    "Persist architecture versions",
    ["type:engineering", "priority:high", "area:backend"],
    "architecture_versions table (JSONB IR + schemaVersion + requirementsRevision + status).",
    ["Versions are immutable once approved"],
    DONE,
  ),
  i(
    3,
    "Architecture pattern library",
    ["type:feature", "priority:high", "area:architecture"],
    "Curated patterns (ECS Fargate + ALB + RDS; static site + S3/CloudFront later) expressed as IR templates.",
    ["Each pattern validates structurally"],
    DONE,
  ),
  i(
    3,
    "Requirements → Architecture transformation",
    ["type:feature", "priority:critical", "area:ai", "area:architecture"],
    "Deterministic pattern selection + AI-assisted parameterization; unresolved values stay unknown.",
    ["No required property is invented; all AI values are `proposed`"],
    DONE,
  ),
  i(
    3,
    "Alternative generation and comparison",
    ["type:feature", "priority:high", "area:ai"],
    "2–3 alternatives (e.g. ECS Fargate vs EKS vs EC2) with advantages, disadvantages, cost assumptions, ops complexity, open questions, confidence.",
    ["Kubernetes is never recommended by default"],
    DONE,
  ),
  i(
    3,
    "Explainable scoring",
    ["type:feature", "priority:high", "area:architecture"],
    "Per-dimension scores derived from documented rules; user-weighted priorities.",
    ["Every score links to the rule and inputs that produced it"],
    DONE,
  ),
  i(
    3,
    "Approval workflow and decision provenance",
    ["type:feature", "priority:critical", "area:frontend", "area:backend"],
    "Approve/reject/modify alternatives and high-impact values; ARCH-008 findings resolve through approval.",
    ["Rejecting a recommendation keeps prior decisions intact (test scenario 4–5)"],
    DONE,
  ),
  i(
    3,
    "Independent architect panel and combined alternatives",
    ["type:feature", "priority:medium", "area:ai", "area:architecture"],
    "Run ≥2 architect agents on different providers independently (runPanel) and surface disagreements; let users combine valid parts of two alternatives (ALT-04, AI-05).",
    ["Disagreements are shown, never silently resolved", "Combined versions validate like any other edit"],
  ),

  // ── M4 ──────────────────────────────────────────────────────────────────
  i(
    4,
    "React Flow canvas with AWS resource nodes",
    ["type:feature", "priority:critical", "area:frontend"],
    "@xyflow/react, node types per catalog kind, VPC/subnet/AZ grouping. Monochrome canvas per docs/DESIGN_SYSTEM.md (dot grid, 1px edges, white/gray nodes).",
    ["Canvas renders any valid IR"],
  ),
  i(
    4,
    "Typed connections",
    ["type:feature", "priority:critical", "area:frontend", "area:architecture"],
    "Connecting nodes asks for a relationship type allowed by the catalog.",
    ["Invalid connections cannot be created"],
  ),
  i(
    4,
    "Properties inspector",
    ["type:feature", "priority:high", "area:frontend"],
    "Edit catalog properties with provenance badges.",
    ["Edits mark values `specified` by the user"],
  ),
  i(
    4,
    "Canvas ↔ IR synchronization and versioning",
    ["type:engineering", "priority:critical", "area:frontend", "area:backend"],
    "Edits produce IR patches → new version; validator runs on every change.",
    ["Test scenario 6: a diagram change updates the IR"],
  ),
  i(4, "Undo/redo, save/restore, version history", ["type:feature", "priority:high", "area:frontend"], "", [
    "Restoring a version creates a new version, never rewrites history",
  ]),
  i(4, "Export PNG and SVG", ["type:feature", "priority:medium", "area:frontend"], "", [
    "Exports match the canvas",
  ]),
  i(
    4,
    "draw.io import foundation",
    ["type:feature", "priority:low", "area:frontend"],
    "Parse draw.io XML; map recognized AWS shapes; unmapped items become annotations requiring review.",
    ["Import never silently creates resources"],
  ),

  // ── M5 ──────────────────────────────────────────────────────────────────
  i(
    5,
    "Rules engine with rule metadata",
    ["type:engineering", "priority:critical", "area:architecture"],
    "Rule registry (id, severity, docs link, evidence builder); policy toggles per org later.",
    ["Rules are unit-tested individually"],
  ),
  i(
    5,
    "Security rules",
    ["type:feature", "priority:high", "area:security"],
    "Encryption at rest, S3 public access, IAM wildcard detection, SG 0.0.0.0/0 on non-HTTP ports.",
    ["Each rule has positive and negative tests"],
  ),
  i(
    5,
    "Network and availability rules",
    ["type:feature", "priority:high", "area:architecture"],
    "Single-AZ data tier, missing NAT for private egress, single points of failure.",
    ["Findings include evidence and remediation"],
  ),
  i(
    5,
    "Findings UI",
    ["type:feature", "priority:high", "area:frontend"],
    "Findings list + canvas highlighting, approve-to-accept flow.",
    ["Blocking findings visibly block generation"],
  ),
  i(
    5,
    "RAG ingestion pipeline with versioned sources",
    ["type:engineering", "priority:high", "area:ai"],
    "pgvector, chunking, metadata (provider/Terraform versions), source references.",
    ["Retrieved text is treated as data, never as instructions"],
  ),
  i(
    5,
    "Retrieval evaluation",
    ["type:engineering", "priority:medium", "area:ai"],
    "Golden question set; relevance metrics tracked in CI.",
    ["Regression in retrieval quality fails CI"],
  ),

  // ── M6 ──────────────────────────────────────────────────────────────────
  i(
    6,
    "Template-based HCL generator for the MVP catalog",
    ["type:feature", "priority:critical", "area:terraform"],
    "Typed templates per resource kind; modules; variables/outputs/locals; provider and version constraints.",
    [
      "Output is byte-identical for identical inputs (golden tests)",
      "Unresolved properties block generation (test scenario 8)",
    ],
  ),
  i(
    6,
    "Isolated Terraform runner",
    ["type:engineering", "priority:critical", "area:terraform", "area:security"],
    "Container sandbox: pinned tool versions, no network except provider mirror, CPU/memory/time limits, temp workspace cleanup, no app secrets.",
    ["Runner cannot read app env or other workspaces"],
  ),
  i(
    6,
    "fmt / init / validate / TFLint / Checkov integration",
    ["type:feature", "priority:high", "area:terraform"],
    "Normalize tool output into findings.",
    ["Invalid Terraform is rejected (test scenario 9)"],
  ),
  i(
    6,
    "Code viewer (Monaco) and generated README",
    ["type:feature", "priority:medium", "area:frontend"],
    "",
    ["Read-only view with file tree and findings gutter"],
  ),
  i(6, "ZIP export", ["type:feature", "priority:high", "area:terraform"], "", [
    "Exported ZIP reproduces the generated tree exactly",
  ]),

  // ── M7 ──────────────────────────────────────────────────────────────────
  i(
    7,
    "GitHub App installation and repository selection",
    ["type:feature", "priority:high", "area:backend"],
    "",
    ["Least-privilege permissions documented"],
  ),
  i(
    7,
    "Branch + pull request creation with validation summary",
    ["type:feature", "priority:high", "area:backend"],
    "",
    ["PR body includes findings summary and IR version"],
  ),
  i(
    7,
    "Git provider abstraction (GitLab/Bitbucket later)",
    ["type:engineering", "priority:low", "area:backend"],
    "",
    ["GitHub implementation behind an interface"],
  ),

  // ── M8 ──────────────────────────────────────────────────────────────────
  i(
    8,
    "Team workspaces, invitations and role management",
    ["type:feature", "priority:high", "area:backend", "area:frontend"],
    "",
    ["Invitation tokens are single-use and expire"],
  ),
  i(
    8,
    "Payment provider abstraction",
    ["type:engineering", "priority:medium", "area:billing"],
    "Provider-neutral subscription model; Stripe adapter only after market/country validation.",
    ["No provider-specific types outside the adapter"],
  ),
  i(
    8,
    "Pricing page and billing dashboard",
    ["type:feature", "priority:medium", "area:billing", "area:frontend"],
    "",
    ["Prices shown are clearly marked as current offers"],
  ),
  i(8, "Usage analytics", ["type:feature", "priority:low", "area:billing"], "", [
    "Per-org usage visible to admins",
  ]),

  // ── M9 ──────────────────────────────────────────────────────────────────
  i(
    9,
    "Monitoring, structured logging and error reporting",
    ["type:engineering", "priority:high", "area:devops"],
    "",
    ["Errors are reported with request ids and no secrets"],
  ),
  i(
    9,
    "Backup and recovery documentation and drill",
    ["type:documentation", "priority:high", "area:devops"],
    "",
    ["A restore drill has been performed and documented"],
  ),
  i(
    9,
    "Security review and multi-tenant isolation testing",
    ["type:engineering", "priority:critical", "area:security"],
    "Threat model review, dependency scan, authz fuzzing across all endpoints.",
    ["No cross-tenant access found"],
  ),
  i(9, "Onboarding flow and product analytics", ["type:feature", "priority:medium", "area:frontend"], "", [
    "Privacy-respecting analytics with documented events",
  ]),
  i(9, "Deployment guide and release process", ["type:documentation", "priority:high", "area:devops"], "", [
    "Tagged releases with changelog",
  ]),
  // ── V1 scope additions (docs/V1_ACCEPTANCE.md) ─────────────────────────────
  i(
    0,
    "Next.js + NestJS monorepo migration (ADR-0012)",
    ["type:engineering", "priority:critical", "area:devops"],
    "npm workspaces: apps/web, apps/api, packages/db, packages/domain; shared identity queries; /api/v1 proxy. See docs/MIGRATION.md.",
    ["MIG-01, MIG-02, MIG-03 pass", "Rollback documented and rehearsed per step"],
    DONE,
  ),
  i(
    2,
    "Live provider smoke tests for Claude, OpenAI, Gemini and Grok",
    ["type:engineering", "priority:high", "area:ai"],
    "Opt-in CI job with real keys (secrets) running one extraction per provider (AI-01, AI-06 live).",
    ["Each configured provider returns schema-valid output for the PRD prompt"],
  ),
  i(
    2,
    "Stream AI responses to the UI",
    ["type:feature", "priority:medium", "area:ai", "area:frontend"],
    "Server-sent events from the API through the web proxy (AI-10).",
    ["First tokens visible < 2s; fallback on provider error"],
  ),
  i(
    3,
    "Architect panel and reviewer agents for alternatives",
    ["type:feature", "priority:critical", "area:ai", "area:architecture"],
    "runPanel across configured providers, reviewer from a different provider, disagreements kept as separate proposals (AI-05, ALT-01).",
    ["≥2 providers propose independently", "Disagreements are shown, never merged silently"],
  ),
  i(
    5,
    "Private organization knowledge bases",
    ["type:feature", "priority:medium", "area:ai", "area:security"],
    "Upload documents per organization; retrieval scoped to the tenant (RAG-05).",
    ["Cross-tenant retrieval test finds nothing"],
  ),
  i(
    6,
    "Cost estimation with the AWS Price List API",
    ["type:feature", "priority:high", "area:architecture", "area:billing"],
    "Per-resource monthly estimate with region, pricing date, assumptions and exclusions; editable usage assumptions (COST-01..03).",
    ["Estimates reproducible from stored price snapshot", "Assumptions visible"],
  ),
  i(
    6,
    "Isolated terraform plan with temporary credentials",
    ["type:feature", "priority:high", "area:terraform", "area:security"],
    "Explicit user action, short-lived AWS credentials never stored, destructive changes highlighted, no apply code path (RUN-03, RUN-04).",
    ["Destroy/replace actions are flagged", "Static check proves no apply path"],
  ),
  i(
    8,
    "Payment provider checkout and webhooks (test mode)",
    ["type:feature", "priority:high", "area:billing"],
    "Provider chosen after market validation; verified, idempotent webhooks update plan_key (BILL-03, BILL-05).",
    ["Upgrade/downgrade/cancel work in test mode", "Replayed webhooks are no-ops"],
  ),
  i(
    9,
    "Move remaining domain writes behind the API where it simplifies ownership",
    ["type:engineering", "priority:low", "area:backend"],
    "Strangler step: evaluate moving project writes from web server actions to the API, with regression tests and rollback.",
    ["Behavior identical; web E2E unchanged"],
  ),
];
