# Security Model

Report vulnerabilities privately to the BeyondStack maintainers; do not open public issues.

## 1. Authentication

- Passwords: bcrypt cost 12; policy ≥ 10 chars with a letter and a number; max 128.
- Login returns the same error for unknown email and wrong password, and compares against a real dummy
  hash for unknown emails to keep timing similar.
- Sessions: 256-bit random token in an `httpOnly`, `SameSite=Lax`, `Secure` (production) cookie; only
  the SHA-256 hash is stored. 30-day sliding expiry, refreshed at most hourly. Suspended users are rejected.
- Password reset and password change revoke **all** sessions; change re-issues one for the current browser.
- Email verification and reset tokens: 256-bit, hashed, single-use, expiring (24 h / 1 h); issuing a new
  token invalidates older ones. Verification requires an explicit POST so link scanners cannot consume it.
- Password reset requests never reveal whether an account exists. Registration does reveal duplicates
  (accepted trade-off for usability; mitigated by rate limiting).

## 1a. API authentication (NestJS, ADR-0012)

The API accepts the same `atlas_session` cookie, validated with the same shared query (`@atlas/db`), so a
session revoked by sign-out, password change or reset is rejected by both apps. Guards run globally in this
order: CSRF (unsafe methods require an allowed `Origin`) → session (secure by default; `@Public()` opts out)
→ tenant/permission (`@RequirePermission`, 404 for non-members). The browser reaches the API only through the
web origin's `/api/v1` proxy, so cookies stay first-party.

## 2. Authorization (RBAC foundation)

Roles: OWNER, ADMIN, MEMBER, VIEWER. Permission matrix in
[`permissions.ts`](../apps/web/src/server/tenancy/permissions.ts). Checked server-side on every call; the UI only
hides what the server already refuses.

## 3. Multi-tenant isolation

- The organization is the tenant boundary. Every tenant-owned row has `organization_id`.
- `requireAccess(actor, orgSlug, action)` resolves membership and role; **non-members get 404**, so IDs
  and slugs of other tenants are indistinguishable from non-existent ones.
- Every project query filters by the resolved `organization_id` — including lookups by UUID.
- Integration tests attempt cross-tenant read/update/archive/restore by slug and by id
  (`tests/integration/tenancy.test.ts`); a mutation check confirmed they fail if the filter is removed.
- Future: PostgreSQL row-level security as defense in depth (M9).

## 4. Input validation and output

All inputs are parsed with Zod at the service boundary. Redirect targets are restricted to same-origin
relative paths. React escapes output; the only `dangerouslySetInnerHTML` is a constant theme script.

## 5. CSRF, headers

Server Actions are protected by Next.js's Origin/Host check. Security headers: `X-Content-Type-Options`,
`X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`. CSP is a backlog item (M9).

## 6. Rate limiting

In-memory fixed windows per IP and per account for register, login, reset, verify, resend, password change
and project creation. Single-instance only; Redis store is an M1 backlog item before horizontal scaling.
The client IP comes from `X-Forwarded-For`, which must be set by a trusted proxy in production.

## 7. Secrets and logging

No secrets in the repo; `.env*` ignored except `.env.example`. Env is validated at startup and dev-only
settings (outbox mail) are refused in production. The logger redacts keys matching
password/token/secret/authorization/cookie/api key. Activity metadata never contains secrets.

## 8. AI and Terraform (planned controls)

See [AI_DESIGN.md](AI_DESIGN.md) (structured outputs, injection handling, server-side keys) and
[TERRAFORM_GENERATION.md](TERRAFORM_GENERATION.md) (isolated runner, no automatic apply).

## 9. Supply chain

`npm audit --omit=dev --audit-level=high` in CI; Dependabot for npm and Actions; `postcss` override for
GHSA-qx2v-qp2m-jg93 et al. Lockfile committed.
