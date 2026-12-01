# Data Model

Source of truth: [`packages/db/src/schema.ts`](../packages/db/src/schema.ts). Migrations: [`packages/db/drizzle/`](../packages/db/drizzle).
All primary keys are UUIDs (`gen_random_uuid()`); all timestamps are `timestamptz`.

## Entities (implemented)

| Table                 | Purpose                             | Tenant-scoped | Notes                                                                              |
| --------------------- | ----------------------------------- | ------------- | ---------------------------------------------------------------------------------- |
| `users`               | Identity                            | —             | `email` unique, lower-cased; `password_hash` bcrypt (cost 12); `email_verified_at` |
| `sessions`            | Server-side sessions                | —             | `token_hash` = SHA-256 of cookie token; 30-day sliding expiry                      |
| `verification_tokens` | Email verification / password reset | —             | hashed, single-use (`used_at`), expiring; one live token per purpose               |
| `oauth_accounts`      | Linked external identities          | —             | unique (`provider`, `provider_account_id`); **no provider wired yet**              |
| `organizations`       | **Tenant boundary**                 | —             | `kind` PERSONAL/TEAM; `plan_key` → `plans.ts`                                      |
| `memberships`         | User ↔ organization with role       | ✔             | unique (`user_id`, `organization_id`); OWNER/ADMIN/MEMBER/VIEWER                   |
| `projects`            | One system being designed           | ✔             | unique (`organization_id`, `slug`); `stage`; `archived_at`; `is_demo`              |
| `activity_events`     | Append-only audit / project history | ✔             | `action`, JSON `metadata` (no secrets, no raw user content)                        |
| `usage_events`        | Metering for entitlements           | ✔             | `metric`, `quantity`                                                               |
| `dev_mail_messages`   | Dev-only mail outbox                | —             | refused in production by env validation                                            |

```
users 1─* memberships *─1 organizations 1─* projects 1─* activity_events
  │                                  └─* usage_events
  ├─* sessions
  ├─* verification_tokens
  └─* oauth_accounts
```

Deletion semantics: deleting an organization cascades to its memberships, projects, activity and usage.
Deleting a user cascades to sessions/tokens/memberships and sets `created_by_id`/`actor_user_id` to NULL so
history survives. There is no user-facing delete yet; projects are archived, never deleted.

## Planned (with milestone)

| Table                                     | Milestone | Shape                                                                                                       |
| ----------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------- |
| `conversations`, `messages`               | M2        | per project; role, content, model, token counts                                                             |
| `requirements_revisions`                  | M2        | `project_id`, `revision`, `ir` JSONB (`atlas.requirements/v0`), `created_by`                                |
| `architecture_versions`                   | M3        | `project_id`, `version`, `requirements_revision`, `status` (draft/proposed/approved/superseded), `ir` JSONB |
| `decisions`                               | M3        | denormalized index of approvals for audit queries                                                           |
| `findings`                                | M5        | per architecture version; rule id, severity, blocking, resolution                                           |
| `knowledge_documents`, `knowledge_chunks` | M5        | source, version, embedding `vector`                                                                         |
| `generations`                             | M6        | architecture version, generator version, content hash, artifact location                                    |

IR documents are stored as validated JSONB with a `schemaVersion`; relational columns hold what we need to
query and enforce (tenant, project, version, status).
