# Frontend and backend performance

**Evidence date: 2026-12-11.** Measured numbers come from `docs/FRONTEND.md` (real `next build` runs, Next.js 15.5.29, webpack, Node 22). Everything marked **[to measure]** has _no_ measurement yet; do not quote it as a result.

## Frontend — measured

| Route (First Load JS, kB, after PR #127) |                                                          kB |
| ---------------------------------------- | ----------------------------------------------------------: |
| shared by all                            |                                                         103 |
| `/` landing                              |                                                         119 |
| auth pages                               |                                                         121 |
| `/w/[org]`, projects list                |                                                         108 |
| `/w/[org]/rules`                         |                                               124 (was 312) |
| project overview                         |                                               129 (was 311) |
| findings                                 |                                               128 (was 310) |
| architecture                             |                                               255 (was 312) |
| designer                                 | 107 (was 413; ≈303 kB gzip deferred, loads after the shell) |
| Terraform tab                            |                                                         123 |

Done: lazy designer (`ssr:false`, space reserved), `html-to-image` loaded only on export, related-docs lazy in findings, `optimizePackageImports` for icons/React Flow, `@atlas/domain-dist` deep-import alias, fonts via `next/font/local` with size-adjusted fallbacks, `memo`/stable `nodeTypes` on the canvas, immutable `/_next/static`, 1-day + SWR cache on `public/` assets, route-level `loading.tsx`.

## Frontend — gaps and proposals **[J]**

1. **[to measure]** LCP, INP, CLS, TTFB and transferred bytes on real pages: add Lighthouse CI (or Playwright + web-vitals) to CI with budgets (e.g. LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on the landing and project pages) and record results in this file.
2. Architecture route still carries ≈135 kB of domain code (catalog, scoring, layer constants, zod). Give `@atlas/domain` subpath `exports`, an ESM build and `sideEffects: false` so the alias is unnecessary and tree-shaking works (noted as a follow-up in `FRONTEND.md`).
3. Designer total bytes are unchanged for users who open it (≈303 kB gz): consider prefetch on hover of the Design tab, and trimming the draw.io importer into a separate chunk loaded on import.
4. Landing page: make it fully static (no auth-dependent work), preload only the UI font, compress the OG/hero images; check the three illustrated sections lazy-load.
5. Cache policy for the API proxy path; `Cache-Control` for authenticated pages stays `private, no-store`.
6. CSP with hash/nonce for the theme script (documented in `FRONTEND.md`, not implemented) — security hardening with a small perf cost to measure.
7. On Vercel: confirm the build succeeds with the monorepo build command; enable the built-in speed insights only on Pro.

## Backend — what is known

- NestJS API, PostgreSQL with pgvector HNSW (`ef_search` 100) for platform passages; private passages searched exactly per tenant (pgvector 0.6 has no iterative index scans). Ingestion via a Postgres job table (`SKIP LOCKED`, backoff, 3 attempts) and an in-process poller (ADR-0016).
- In-memory rate limiting in web only; no API rate limiting until Redis.
- Live ingestion: 32 of 35 sources, 758 passages (earlier session). No latency or throughput numbers are recorded anywhere.

## Backend — proposals **[J]** (all **[to measure]** first)

1. Baseline with k6 or autocannon against a seeded DB: p50/p95/p99 for `GET /projects`, `GET /architecture/:v`, findings, `POST /requirements/messages` **with the fixture AI** (so you measure Atlas, not the model), and `POST /terraform` generation (pure function; expect milliseconds — measure).
2. Postgres: `EXPLAIN (ANALYZE, BUFFERS)` on the top 10 queries; confirm indexes on tenant + project foreign keys, `usage_events` rollups, and job-table polling; set the pool size to the host's connection limit (serverless-style hosts need a pooler).
3. AI path dominates latency (12–59 s for large Terraform generations, evaluation 2026-12-11). Stream, cache stable prompt prefixes, run independent architects in parallel, and show progress; do not block HTTP requests longer than the host's timeout (Vercel functions have limits — and the API is not on Vercel).
4. Move ingestion to a separate worker process when volume grows (already planned); add Redis for rate limiting and short-lived caches (rules registry, catalog) when running more than one instance.
5. Observability (#92): request ids, structured logs, OpenTelemetry traces across web → API → DB → provider, and a dashboard for p95 and AI cost per request.
6. Load-test the zip endpoint and large IRs (hundreds of resources) for memory use.

## Sources

`docs/FRONTEND.md` (measured), `docs/adr/0016-knowledge-base-pgvector.md`, `docs/DEPLOYMENT.md`. Add dated links to the Core Web Vitals thresholds and Vercel limits when this file is next refreshed (the Vercel fair-use page was read on 2026-12-11: https://vercel.com/docs/limits/fair-use-guidelines).
