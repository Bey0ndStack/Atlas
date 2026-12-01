# ADR-0004: First-party server-side session authentication, OAuth-ready

**Status:** Accepted · 2026-11-30

## Context

Needs: email/password, email verification, password reset, revocable sessions ("sign out everywhere" on
password change), and later OAuth and SSO. Makka uses NextAuth v4 with JWT sessions.

## Decision

Implement a small first-party auth module: bcrypt password hashes, random session tokens stored only as
SHA-256 hashes in `sessions`, httpOnly cookies, hashed single-use verification/reset tokens. An
`oauth_accounts` table models linked identities so OAuth providers can be added (M1 backlog) without schema
changes. SSO (SAML/OIDC) is an Enterprise item.

## Consequences

- Instant revocation and full control over verification/reset flows; no JWT invalidation problem.
- Small, auditable surface, fully covered by integration tests.
  − We own security-sensitive code; it must stay small and reviewed. Re-evaluate adopting a maintained
  library (e.g. Auth.js/Better Auth) when OAuth/SSO work starts.
