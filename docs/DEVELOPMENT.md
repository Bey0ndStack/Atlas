# Development

## Prerequisites

Node.js 22+, npm 10+, PostgreSQL 16+ with the **pgvector** extension (local, e.g. `apt install postgresql-16-pgvector`,
or `docker compose up db`, which uses `pgvector/pgvector:pg17`). Migration 0003 runs `CREATE EXTENSION IF NOT EXISTS vector`;
if the app role may not create extensions, run that once as a superuser in `atlas` and `atlas_test`.

## Setup

```bash
cp .env.example .env
# set AUTH_SECRET to a random value: openssl rand -base64 48
npm ci
createdb atlas && createdb atlas_test     # or use docker compose (creates both)
npm run db:migrate
npm run db:seed                           # demo@atlas.local / SEED_DEMO_PASSWORD
npm run dev
```

`.npmrc` sets `legacy-peer-deps=true`: npm 10's resolver crashes on Vitest 4's optional peer graph
(`Cannot read properties of null (reading 'edgesOut')`). Revisit when npm or Vitest fixes it.

## Everyday commands

| Command                                  | What it does                                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run dev`                            | Builds shared packages, starts web on :3000 and the NestJS API on :4000 (proxied at `/api/v1`) |
| `npm run check`                          | ESLint, `tsc --noEmit`, Prettier check, unit tests                                             |
| `npm run test:integration`               | Service tests against `DATABASE_URL_TEST` (must contain "test"; it is truncated)               |
| `npm run test:e2e`                       | Playwright journey against a running dev server; set `CHROME_PATH` to use an installed Chrome  |
| `npm run db:generate -- --name <change>` | Create a SQL migration from schema changes                                                     |
| `npm run db:migrate`                     | Apply migrations                                                                               |
| `npm run roadmap`                        | Regenerate `docs/ROADMAP.md` from the backlog data                                             |
| `npm run kb -- seed`                     | Register the platform documentation library and queue ingestion jobs                           |
| `npm run kb -- ingest`                   | Run ingestion until the queue is empty (fetches allowlisted documentation over the network)    |
| `npm run kb -- eval`                     | Recall@5 / MRR of the golden question set against the current index                            |
| `npm run kb -- status`                   | Per-source ingestion status                                                                    |
| `npm run rules:check-links`              | Check that every rule reference URL resolves (needs network)                                   |
| `npm run github:bootstrap -- --dry-run`  | Validate/preview the GitHub backlog                                                            |

## AI providers

Set any of `ANTHROPIC_*`, `OPENAI_*`, `GEMINI_*`, `XAI_*` (key **and** model) in `.env`; see `.env.example`.
`GET /api/v1/ai/providers` (signed in) shows which providers are usable. With none configured, the requirements
chat is disabled with a clear message and requirements can still be edited manually.

## Knowledge base

Embeddings default to the local lexical model (`atlas-hash-v1`, not semantic). Set `ATLAS_EMBEDDINGS=openai` or
`gemini` (uses that provider's key) for semantic retrieval, then re-seed and re-ingest: vectors are stored per model.
The API polls `ingestion_jobs` every 2 s (`ATLAS_KNOWLEDGE_WORKER=off` disables it). Without an AI provider, "Ask"
is hidden and search returns cited passages only.

## E2E tests

The requirements journey uses scripted model responses. Start the API in fixture mode (dev/test only):

```bash
(cd apps/api && ATLAS_AI_FIXTURES=$PWD/../web/tests/e2e/fixtures/analyst.json \
  node --env-file-if-exists=../../.env ../../node_modules/@nestjs/cli/bin/nest.js start) &
npm run dev -w @atlas/web &
CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
```

The M5 journey needs the knowledge worker on (the default outside tests). Make sure no older API process still
holds port 4000 (`pkill -f apps/api/dist/main`): a stale fixture-mode process reports a scripted AI provider.

Fixture replies stream to the chat in 7-character pieces. To watch the streaming UI by hand, add
`ATLAS_AI_FIXTURE_STREAM_MS=40` (a pause between pieces) to the API environment; leave it unset in tests.
The mobile layout check (`tests/e2e/mobile.spec.ts`) runs at 390px and needs the demo organization seeded
(`npm run db:seed`) or a user created by the spec itself; it fails on any horizontal overflow.

Restart the API before each run: the fixture queue is consumed in order (two analyst turns, then the architect narrative; the reviewer is skipped because only one provider is configured).

### As CI runs them

The `e2e` job in `.github/workflows/ci.yml` runs all five journeys against a fresh PostgreSQL + pgvector database.
To reproduce it locally (fresh database, no `.env` overrides), build the API and let Playwright start both servers;
it waits for `/api/v1/health` (API) and `/api/health` (web) before the first test, and stops them afterwards:

```bash
export DATABASE_URL=postgresql://…/atlas_e2e AUTH_SECRET=<32+ chars> MAIL_TRANSPORT=outbox \
  ATLAS_API_URL=http://localhost:4000 ATLAS_AI_FIXTURES=$PWD/apps/web/tests/e2e/fixtures/analyst.json \
  E2E_START_SERVERS=1
npm run build:packages && npm run db:migrate && npm run db:seed && npm run build -w @atlas/api
cd apps/web && npx playwright test
```

Tests run on one worker because the scripted AI responses are a single ordered queue. On failure, CI uploads the
HTML report, traces and screenshots as the `playwright-artifacts` artifact.

## Dev mailbox

With `MAIL_TRANSPORT=outbox`, all mail is stored in `dev_mail_messages` and shown at `/dev/mailbox`
(404 in production).

## Conventions

- Web server code lives in `apps/web/src/server/**`; UI never imports the DB client (lint-enforced).
- New backend domains go in `apps/api` (NestJS); shared schema/queries in `packages/db` (ADR-0012).
- Every tenant-scoped service begins with `requireAccess`.
- Pure domain logic in `packages/domain` has no I/O.
- Don't add UI for features that don't work. Planned features may be described, never faked.
