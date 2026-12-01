# ADR-0006: Separate, versioned Requirements IR and Architecture IR with provenance

**Status:** Accepted · 2026-11-30

## Decision

Two schemas: Requirements IR (what the user wants) and Architecture IR (the proposed solution), each with
`schemaVersion` and monotonic revisions/versions. Every important value carries provenance with an explicit
state: specified, inferred, unknown, proposed, approved, rejected. Invariants are enforced in the schema:
unknown has no value; inferred needs a rationale; approved/rejected record who and when; only users or
documents can "specify". The Architecture IR is the single source for diagram, validation and generation.

## Consequences

- Missing information is visible and drives clarification instead of hidden defaults.
- Decisions are traceable and reversible (new versions).
  − More verbose documents and UI work to present states clearly.
