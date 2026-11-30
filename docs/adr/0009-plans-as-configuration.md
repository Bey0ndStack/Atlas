# ADR-0009: Plans and entitlements as configuration

**Status:** Accepted · 2026-11-30

## Decision

Plans live in `src/server/billing/plans.ts` with numeric limits and feature flags keyed by entitlement,
referenced by `organizations.plan_key`. Code asks "is this org within `activeProjects`?" — never "is this
the Pro plan?". Usage is recorded in `usage_events`. No payment provider until the market is validated.

## Consequences

- Pricing experiments don't touch feature code. − Plan changes currently need a deploy; move to DB-backed
  plans when billing ships (M8).
