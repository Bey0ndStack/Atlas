# ADR-0005: Organization as tenant boundary; personal organization per user

**Status:** Accepted · 2026-11-30

## Decision

`organizations` is the tenant. Every user gets a PERSONAL organization at sign-up (their personal
workspace); TEAM organizations come in M8. Users relate to organizations via `memberships` with a role.
URLs are `/w/<orgSlug>/…`. All tenant access goes through `requireAccess`, which returns 404 for non-members.

## Consequences

- "Personal workspace" and "organization" are one concept: teams later need no data migration.
- A single choke point for authorization; easy to test and audit.
  − Personal orgs are created even for users who will only join teams (cheap; acceptable).
