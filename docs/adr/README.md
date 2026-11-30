# Architecture Decision Records

| #                                                         | Decision                                                                | Status               |
| --------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------- |
| [0001](0001-modular-monolith-nextjs.md)                   | Modular monolith on Next.js + TypeScript                                | Accepted             |
| [0002](0002-drizzle-orm.md)                               | Drizzle ORM and SQL migrations (not Prisma)                             | Accepted             |
| [0003](0003-postgresql.md)                                | PostgreSQL as the system of record; pgvector for RAG later              | Accepted             |
| [0004](0004-server-side-session-auth.md)                  | First-party server-side session auth, OAuth-ready                       | Accepted             |
| [0005](0005-organization-tenancy.md)                      | Organization as tenant boundary; personal org per user                  | Accepted             |
| [0006](0006-separate-requirements-and-architecture-ir.md) | Separate, versioned Requirements IR and Architecture IR with provenance | Accepted             |
| [0007](0007-deterministic-terraform-generation.md)        | Deterministic, template-based Terraform generation                      | Accepted             |
| [0008](0008-isolated-terraform-runner.md)                 | Isolated runner for Terraform tooling                                   | Accepted (not built) |
| [0009](0009-plans-as-configuration.md)                    | Plans and entitlements as configuration                                 | Accepted             |

Format: Context · Decision · Consequences. New ADRs are append-only; superseded ones are marked, not deleted.
