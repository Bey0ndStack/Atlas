# Architecture Decision Records

| #                                                         | Decision                                                                | Status                                             |
| --------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------- |
| [0001](0001-modular-monolith-nextjs.md)                   | Modular monolith on Next.js + TypeScript                                | Accepted                                           |
| [0002](0002-drizzle-orm.md)                               | Drizzle ORM and SQL migrations (not Prisma)                             | Accepted                                           |
| [0003](0003-postgresql.md)                                | PostgreSQL as the system of record; pgvector for RAG later              | Accepted                                           |
| [0004](0004-server-side-session-auth.md)                  | First-party server-side session auth, OAuth-ready                       | Accepted                                           |
| [0005](0005-organization-tenancy.md)                      | Organization as tenant boundary; personal org per user                  | Accepted                                           |
| [0006](0006-separate-requirements-and-architecture-ir.md) | Separate, versioned Requirements IR and Architecture IR with provenance | Accepted                                           |
| [0007](0007-deterministic-terraform-generation.md)        | Deterministic, template-based Terraform generation                      | Accepted                                           |
| [0008](0008-isolated-terraform-runner.md)                 | Isolated runner for Terraform tooling                                   | Accepted (not built)                               |
| [0009](0009-plans-as-configuration.md)                    | Plans and entitlements as configuration                                 | Accepted                                           |
| [0010](0010-monochrome-design-system.md)                  | Premium monochrome design system                                        | Accepted (palette and typeface superseded by 0018) |
| [0011](0011-atlas-eye-logo-kit.md)                        | Official Atlas eye logo kit                                             | Superseded by 0018                                 |
| [0012](0012-nextjs-nestjs-hybrid.md)                      | Next.js web + NestJS API hybrid                                         | Accepted                                           |
| [0013](0013-multi-provider-multi-agent-ai.md)             | Multi-provider, multi-agent AI                                          | Accepted                                           |
| [0014](0014-visual-designer-on-shared-edit-engine.md)     | Visual designer on the shared architecture edit engine                  | Accepted                                           |
| [0015](0015-deterministic-rule-registry.md)               | Deterministic rule registry with overrides                              | Accepted                                           |
| [0016](0016-knowledge-base-pgvector.md)                   | Knowledge base on PostgreSQL + pgvector with table-backed jobs          | Accepted                                           |
| [0017](0017-official-aws-icons-and-lucide.md)             | Official AWS Architecture Icons; Lucide for interface icons             | Accepted                                           |
| [0018](0018-contour-identity.md)                          | Contour identity — new logo, typeface and palette                       | Accepted (palette superseded by 0021)              |
| [0019](0019-ai-cost-accounting.md)                        | AI cost accounting from an operator-supplied price table                | Accepted                                           |
| [0020](0020-single-instance-aws-deployment.md)            | Single-instance AWS deployment for development and first customers      | Accepted                                           |
| [0021](0021-contour-calm.md)                              | Contour Calm: calmer palette, shapes instead of dots, mobile bottom bar | Accepted                                           |
| [0022](0022-streaming-chat-replies.md)                    | Streaming chat replies over Server-Sent Events                          | Accepted                                           |
| [0023](0023-ui-components-pass.md)                        | Component pass: themed Select, buttons, card tables, Activity, tabs     | Accepted                                           |

Format: Context · Decision · Consequences. New ADRs are append-only; superseded ones are marked, not deleted.
