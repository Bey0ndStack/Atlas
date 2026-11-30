# ADR-0015: Deterministic rule registry with overrides

**Status:** Accepted · 2026-11-30 · Implements M5 ([ROADMAP](../ROADMAP.md)), builds on ADR-0006 and ADR-0014

## Context

M1–M4 validated architectures with one function (ARCH-000…009, SEC-001). M5 adds security, network,
availability and dependency rules, per-organization policy settings and accepted risks. Findings must stay
reproducible, explain themselves with evidence, block approval when they matter, and never be decided by a model.

## Decision

- **Registry in `@atlas/domain`.** Every rule is a `RuleDefinition`: id, name, version, category (structure,
  provenance, security, network, availability), description, default severity, affected resource kinds, required
  evidence, remediation, blocking, overridable, references (real AWS / Terraform pages), `canDisable`, a
  documentation query, and a pure `evaluate(ctx)`. The existing structural checks run as one cached pass that the
  ARCH/SEC-001 entries read from, so their behavior is unchanged.
- **Requirement-aware, never guessed.** Rules receive `RequirementFacts` (availability target, exposure, data
  classification) taken only from requirements a person decided. An unknown fact yields an
  `insufficient_information` finding, not a pass. Each finding is a `violation`, `recommendation` or
  `insufficient_information`; a hit can raise severity or blocking (e.g. a public bucket with confidential data is
  critical and not overridable).
- **Same engine everywhere.** The API (edits, approval, version reads) and the browser draft call the same
  `validateArchitecture(ir, { requirements, disabledRules })`. React only displays results.
- **Organization settings.** Owners/admins may disable rules with `canDisable` (policy rules), with a reason of at
  least 10 characters, recorded in `activity_events`. Structural and provenance rules are always on.
- **Overrides are data in the IR, not edits to it.** `override_finding` stores reason, user, time, rule version and
  an FNV-1a hash of the evidence in `ir.overrides`. An override only clears `blocking` while version and evidence
  are unchanged; otherwise it is shown as stale and the finding blocks again. Overrides never change resources.
  Non-overridable findings (e.g. SSH/RDP open to the internet) are refused.
- **Revalidation.** Every edit, approval and version read revalidates with current requirements and settings; a
  stored result that differs is flagged as stale in the UI.

## Consequences

- Adding a rule is one registry entry plus positive/negative tests; the metadata test fails if anything is missing.
- Rule versions must be bumped when a rule's meaning changes, which invalidates existing overrides — intended.
- Findings depend on decided requirements, so changing a requirement can create or clear findings on the next
  revalidation; the stale banner makes that visible.
- `npm run rules:check-links` verifies references where network access exists.
