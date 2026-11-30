# ADR-0008: Isolated runner for Terraform tooling

**Status:** Accepted (not yet built — Milestone 6) · 2026-11-30

## Decision

`terraform`, `tflint` and `checkov` never run in the web process. A `Runner` interface executes jobs in an
ephemeral container with pinned tool versions, CPU/memory/time limits, a temporary workspace, network
limited to a provider mirror, no application secrets, and guaranteed cleanup. The same interface will
support customer-hosted runners (Enterprise). `apply` is not a supported job type.

## Consequences

- Untrusted code and tooling cannot reach app secrets or other tenants' data.
  − Requires container infrastructure and a job queue before M6.
