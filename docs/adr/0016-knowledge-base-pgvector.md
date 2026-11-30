# ADR-0016: Knowledge base on PostgreSQL + pgvector with table-backed ingestion jobs

**Status:** Accepted · 2026-11-30 · Implements M5 RAG ([ROADMAP](../ROADMAP.md)), builds on ADR-0003 and ADR-0013

## Context

Atlas needs retrieval over AWS documentation, Well-Architected guidance, Terraform provider docs and private
organization documents, with citations users can check, strict tenant isolation, and protection against
instructions hidden in documents. The build environment has no hosted embedding keys and only partial network
access.

## Decision

- **pgvector in the existing database** (`knowledge_sources`, `knowledge_chunks` with `vector(512)` and an HNSW
  cosine index, `ingestion_jobs`). No separate vector store: tenancy, backups and migrations stay in one place.
- **Platform vs private sources.** Platform sources have `organization_id` NULL; private sources belong to one
  organization. Retrieval searches platform passages through the HNSW index and the tenant's private passages
  exactly, then merges — pgvector 0.6 filters after the approximate scan, which could otherwise drop a tenant's
  passages.
- **Controlled fetching.** HTTPS only, an allowlist of documentation hosts/paths, no redirects, 2 MB and 20 s caps.
  Licences and versions are recorded per source.
- **Jobs in PostgreSQL, not BullMQ.** Ingestion jobs are rows claimed with `FOR UPDATE SKIP LOCKED`, retried with
  exponential backoff (3 attempts), processed by an in-process poller (off in tests) or `npm run kb -- ingest`.
  Content hashes make re-ingestion idempotent; chunks are replaced atomically so a failure keeps the old index.
  Redis/BullMQ can replace the poller later without changing the job contract.
- **Configurable embeddings.** `ATLAS_EMBEDDINGS=local|openai|gemini`, all 512-dimensional. The default local
  model (`atlas-hash-v1`) is deterministic lexical feature hashing — explicitly not semantic, and labelled so in
  the UI. A hosted provider without a key is reported as not configured. Vectors are tagged with their model and
  only compared with the same model.
- **Retrieved text is data.** Passages are scanned for injection patterns and flagged; they are given to the
  explainer only inside delimited, untrusted blocks under a system prompt that forbids following them; answers
  may cite only retrieved passage ids (others are dropped and counted). Without an AI provider the API returns
  the passages themselves ("sources only").
- **Evaluation.** A golden question set (`knowledge/eval/golden.json`) reports Recall@5 and MRR via
  `npm run kb -- eval`; the integration suite asserts Recall@5 ≥ 0.8 on fixtures.

## Consequences

- Production PostgreSQL needs the `vector` extension (RDS supports it); CI uses `pgvector/pgvector:pg17`.
- Changing the embedding model requires re-ingestion.
- Lexical retrieval works for keyword-rich questions but not paraphrases; semantic models need keys and a
  re-evaluation on an independently written question set before claims about quality.
