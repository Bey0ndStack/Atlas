# ADR-0003: PostgreSQL as system of record

**Status:** Accepted · 2026-11-30

## Decision

PostgreSQL for relational data and IR documents (validated JSONB with `schemaVersion`). pgvector for the
knowledge engine in M5 (compose already uses the `pgvector/pgvector:pg17` image; the extension is not yet
enabled). Redis is optional and introduced only for shared rate limiting / job coordination when needed.

## Consequences

- One datastore to operate, back up and secure; transactions across domains.
- JSONB keeps IR evolution cheap while relational columns enforce tenant and versioning invariants.
  − Large-scale vector search may outgrow pgvector; revisit with data.
