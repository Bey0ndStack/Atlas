# Deploying Atlas (Vercel first) and what the owner must provide

**Verified on 2026-12-11.** Sources: `docs/DEPLOYMENT.md`, `apps/web/next.config.ts`, Vercel docs/terms fetched on that date (links below).

## Hard facts

- **Claude's build sandbox cannot deploy**: `api.vercel.com` and `console.neon.tech` are blocked by the egress proxy (HTTP 403), and there is no Vercel login/token. The owner (or a machine with network access and a token) must run the deploy. Do not try to work around the proxy.
- **Vercel Hobby is "personal or non-commercial" only.** Vercel Terms of Service §4 (page last updated 2026-10-19): _"You shall only use the Services under a Hobby plan for your personal or non-commercial use."_ Vercel may remove Hobby deployments with or without notice, and may terminate an account that exceeds usage limits (§19.1). Practical reading (not legal advice): a private demo or pre-launch staging with no customers and no payments is within the spirit of Hobby; a SaaS that charges customers is not and needs Pro (Vercel docs list Pro at $20 per user per month; re-check) or another host. Hobby included usage per Vercel's fair-use page (2026-11-12): 100 GB fast data transfer, 1,000,000 function invocations, 10 GB fast origin transfer, 4 hours active CPU; Vercel can pause a Hobby team that exceeds them.
  - https://vercel.com/terms · https://vercel.com/docs/limits/fair-use-guidelines · https://vercel.com/docs/plans/hobby
- Vercel hosts only the **Next.js web app**. The **NestJS API** (long-lived Node server with a knowledge-ingestion worker) and **PostgreSQL with pgvector ≥ 0.6** need separate hosting; Atlas is not a serverless-only app.

## Architecture of a first (free) staging deployment

```
Browser → Vercel (apps/web, Next.js)  --rewrite /api/v1/* → ATLAS_API_URL-->  API host (apps/api, Node 22)  → Postgres + pgvector
```

Free options to evaluate (check each provider's current free tier and terms before choosing; none was verified from the sandbox): Neon or Supabase for Postgres with pgvector; Render, Fly.io or Railway for the NestJS API; or run API + DB on one small VM. Free tiers often sleep or limit hours — acceptable for a demo only.

## Owner steps for the Vercel web app

1. Create the Vercel account/team (Hobby for demo; Pro before charging users) and import the GitHub repo `Bey0ndStack/Atlas` (grant the Vercel GitHub app access to that private repo).
2. Project settings (**untested — no deploy was possible from the sandbox; verify on the first preview**): framework Next.js; root directory `apps/web` with "Include source files outside of the Root Directory" enabled; install command `cd ../.. && npm ci` (npm workspaces; `.npmrc` has `legacy-peer-deps=true`); build command `cd ../.. && npm run build:packages && npm run build -w @atlas/web` (root `package.json` scripts: `build:packages` builds `@atlas/domain` and `@atlas/db`, which the web app needs). `next.config.ts` sets `output: "standalone"` and `outputFileTracingRoot` to the repo root — Vercel ignores standalone, but if the build fails, try removing it only for Vercel via an env check in a PR. No `vercel.json` exists in the repo.
3. Environment variables (Production + Preview): `ATLAS_API_URL` (https URL of the API — it is read in `rewrites()` in `next.config.ts`, so it must be set **at build time**; with it unset there is no `/api/v1` proxy), `APP_URL` (the Vercel URL, https), `AUTH_SECRET` (≥ 32 random characters), `DATABASE_URL` (the web app reads the DB for auth/session), `MAIL_TRANSPORT` (a production transport is **not implemented** — production start fails by design until it is; see below).
4. Deploy a preview first; open `/api/health`; then run through register → verify → login.

## Blockers before any public deployment (from `docs/DEPLOYMENT.md` and the hand-off)

- Production mail transport (#34) — without it the web app refuses to start in production. Either implement a provider (needs a mail provider account) or use an explicitly marked dev/demo mode behind a flag (a code change, to be agreed with the owner).
- Redis-backed rate limiting if more than one instance (#35); TLS proxy sets `X-Forwarded-For`; CSP/HSTS (M9); monitoring/error reporting (#92); managed Postgres with backups and a tested restore (#93); security review (#94).
- Knowledge base needs outbound HTTPS to the documentation allowlist from the API host; run `npm run kb -- seed && npm run kb -- ingest` once per environment and after changing `ATLAS_EMBEDDINGS`.
- Migrations are a separate step: `npm run db:migrate` against the production `DATABASE_URL`; migration 0003 needs `CREATE EXTENSION IF NOT EXISTS vector;` (master user).
- Infrastructure deployments of Atlas itself require explicit approval from BeyondStack owners (`docs/DEPLOYMENT.md`).

## Everything that needs the owner (accounts, keys, decisions)

AI provider keys (#98) · payment provider (#89, #103) · GitHub App for PR delivery (#85–#87) · AWS sandbox account for `terraform plan` (#102) and Price List cost estimation (#101) · Redis (#35) · production mail (#34) · OAuth apps (#37) · hosting accounts (#96) · a repository plan that allows branch protection, or making the repo public (#17) · an independent 30+ question retrieval-evaluation set (#118) · rotating the Anthropic key that was pasted into chat on 2026-12-11.
