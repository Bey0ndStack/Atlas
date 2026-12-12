# Atlas — architecture summary

Source of truth: `docs/ARCHITECTURE.md`, `docs/ARCHITECTURE_IR.md`, `docs/AI_DESIGN.md`, `docs/TERRAFORM_GENERATION.md`, `docs/SECURITY.md`, ADRs.
**Verified on 2026-12-11** against the repo at `main` `7a9cd88` + `dev` docs.

## Monorepo (npm workspaces)

| Path              | Role                                                                                                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | Next.js 15.5 (App Router, server components by default). UI, auth flows, workspaces, designer, Terraform tab. Proxies `/api/v1/*` to the API (`ATLAS_API_URL`). `output: "standalone"`. Dev :3000                                         |
| `apps/api`        | NestJS, prefix `/api/v1`, :4000. Guards: CSRF → session → tenant. AI providers/agents, requirements, architecture, rules, knowledge (worker + `kb` CLI), Terraform endpoints (+ zip)                                                      |
| `packages/db`     | Drizzle schema, migrations 0000–0003 (0003 needs pgvector), seed                                                                                                                                                                          |
| `packages/domain` | Pure logic, built to `dist` (CommonJS): IR schemas, catalog, rule registry + validator, requirements engine, patterns, scoring, cost, combine, edits/diff, draw.io import, knowledge helpers, permissions, plans, **Terraform generator** |

Stack: PostgreSQL 16+ with pgvector (512-d HNSW cosine), server-side sessions (hashed tokens), organization tenancy (404 for non-members).

## Flow

```
Requirements chat (AI proposes) → Requirements IR (provenance: specified | approved | inferred | proposed | unknown)
  → deterministic pattern selection → alternatives (rule-based 9-dimension scores; AI writes the narrative only)
  → independent architects + reviewer on another provider → Architecture IR versions (immutable)
  → visual designer / draw.io import → validator + 30 rules (findings: violation | recommendation | needs-information)
  → user approval → generateTerraform() (templates, no LLM) → zip / (planned) runner → plan → cost → GitHub PR
```

## AI design (AI_DESIGN.md, ADR-0013)

- AI **proposes**, users **decide**. The model can only emit `inferred`/`proposed` values, never `specified`/`approved`.
- Structured output only; schema validation with ≤2 repairs; failure is surfaced, not persisted.
- **The model never writes Terraform.** Even valid JSON passes the deterministic validator.
- Providers: Anthropic, OpenAI, Gemini, xAI (HTTP adapters); role-based agents with fallback; usage metering per provider, monthly allowance enforced before the call (HTTP 402); cost per call from an operator-supplied dated price table (ADR-0019).
- Fixture provider: `ATLAS_AI_FIXTURES` (JSON queue consumed in order; process-global — restart API between E2E runs).
- Prompt-injection stance: user text and retrieved docs are data in delimited sections; tools allow-listed.
- **Anthropic adapter**: fixed on branch `fix/anthropic-current-models` — current models reject `temperature` and forced `tool_choice` (details in `ai-evals.md`). Gemini/OpenAI-compatible adapters still send `temperature` (unverified for newer models).

## Streaming chat (ADR-0022)

`POST …/requirements/messages/stream` (and `…/messages/retry/stream`) answers with SSE events `delta`, `done`, `error`. Only the analyst `reply` streams (incrementally decoded from the forced tool call); validation still runs on the complete result; only the first attempt of the first provider streams; closing the connection cancels the model call (ai run outcome `cancelled`). Caddy routes the two stream paths with `flush_interval -1` and no compression. Code: `apps/api/src/ai/{sse,reply-stream,structured,agents}.ts`, `common/sse-response.ts`, `requirements/*`; web: `lib/sse.ts`, `lib/text-reveal.ts`, `components/requirements/*`.

## Terraform generator (ADR-0007)

- `generateTerraform({ ir, approved })` is pure and deterministic (byte-identical for the same IR + generator version; golden trees for network-only and full stack, 25 seeded order shuffles, hygiene and purity tests: see the `atlas-deterministic-path` skill).
- Refuses (returns blockers) when: not approved; blocking findings; kind without template; relationship without mapping (`connects_to`); unresolved property; duplicate relationship ids; template refusal (e.g. no `secured_by` security group).
- Policy: `publicly_accessible = true` on RDS only if explicitly specified/approved, with a README warning; RDS uses `manage_master_user_password = true` (no password in the tree); `required_version >= 1.6.0`; IR text is escaped (no HCL injection).
- Layout: root `versions.tf/main.tf/variables.tf/outputs.tf/README.md` + `modules/{network,edge,compute,data}`.
- Never: automatic `terraform apply`. Plan only with explicit user authorization and user-scoped credentials (future).
- Planned runner (ADR-0008): `fmt -check → init -backend=false → validate → tflint → checkov` in an isolated sandbox. **Does not exist yet.**

## Web architecture (docs/FRONTEND.md)

Semantic tokens `--atlas-*` in `src/styles/tokens.css` (no color literals elsewhere; test-enforced); dark/light with no flash (blocking head script); WCAG AA contrast checked by 97 pairs per run in tests; designer lazy-loaded (React Flow chunk ≈303 kB gz deferred); `@atlas/domain` deep-imports via `@atlas/domain-dist/*` alias to avoid pulling the whole barrel into client routes.

## Security notes (docs/SECURITY.md)

Security headers on web: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy. **No CSP, no HSTS yet** (OPS backlog). In-memory rate limiting in web only (Redis planned). Registration reveals duplicate emails (accepted, rate-limited). Production start currently fails by design without a production mail transport.
