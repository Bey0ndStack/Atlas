# Architecture IR (`atlas.architecture/v0`)

**Status:** schema, resource catalog and structural validator implemented in
[`packages/domain/src/ir/`](../packages/domain/src/ir). Persistence, approval UI and canvas sync are Milestones 3–4.

The Architecture IR is the **single source of truth** for the diagram, the validator and the Terraform
generator. Diagram layout is stored on resources but never affects validation or generation.

## 1. Document

| Field                  | Meaning                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`        | `atlas.architecture/v0`                                                                                                    |
| `projectId`, `version` | monotonic version; approved versions are immutable                                                                         |
| `requirementsRevision` | Requirements IR revision it was derived from                                                                               |
| `provider`             | `name: aws`, tracked `region`, `terraformProviderConstraint` (default `~> 6.0`)                                            |
| `resources[]`          | `id` (snake_case → Terraform name), `kind`, `name`, `parentId` (placement), `properties` (tracked), `provenance`, `layout` |
| `relationships[]`      | typed edges: `id`, `type`, `from`, `to`, optional tracked `port`, `provenance`                                             |
| `assumptions[]`        | statements with what they affect                                                                                           |
| `decisions[]`          | options, chosen option, rationale, provenance                                                                              |

## 2. Provenance and decision states

Every important value is `{ value?, provenance }` where provenance records `state`, `source`
(`user` / `ai` / `document` / `template` / `system`, with a ref), `rationale`, `evidence[]` (document ref +
version), `decidedBy`, `decidedAt`, and `revision`.

| State       | Meaning                                                     | Enforced invariant                                                 |
| ----------- | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| `specified` | stated by the user (or a user-supplied document)            | source must be `user` or `document`                                |
| `inferred`  | derived by the system/AI                                    | `rationale` required                                               |
| `unknown`   | not known yet                                               | **`value` must be absent** — unknown is never `false` or a default |
| `proposed`  | suggested by the AI, awaiting decision                      | —                                                                  |
| `approved`  | accepted by a user                                          | `decidedBy` + `decidedAt` required                                 |
| `rejected`  | declined by a user; kept for history, ignored by validation | `decidedBy` + `decidedAt` required                                 |

## 3. Resource catalog (MVP)

`aws.vpc`, `aws.subnet`, `aws.route_table`, `aws.internet_gateway`, `aws.nat_gateway`,
`aws.security_group`, `aws.alb`, `aws.ecs_cluster`, `aws.ecs_service`, `aws.ecs_task_definition`,
`aws.rds_postgres`, `aws.s3_bucket`, `aws.iam_role`. The catalog
([`catalog.ts`](../packages/domain/src/ir/catalog.ts)) is an allow-list: per kind it defines allowed parents,
properties (type, required, high-impact) and nothing else may enter an IR.

## 4. Typed relationships

A diagram edge is valid only if `(type, fromKind, toKind)` is listed in `RELATIONSHIP_RULES`:
`routes_to` (ALB → ECS service), `connects_to` (service → RDS/S3), `uses` (service → task/cluster/subnet, …),
`secured_by` (→ security group), `assumes_role` (task → IAM role), `associated_with` (route table → subnet),
`routes_via` (route table → IGW/NAT), `depends_on` (any → any). An ECS → RDS line is therefore a
`connects_to` relationship with a port, not a drawing.

## 5. Placement

`parentId` expresses containment (subnet in VPC, NAT in subnet, ALB/service/RDS in VPC). Subnet membership
of multi-subnet resources is expressed with `uses` relationships.

## 6. Validator rules (deterministic)

| Rule     | Detects                                                                      | Blocking                       |
| -------- | ---------------------------------------------------------------------------- | ------------------------------ |
| ARCH-000 | document violates schema (incl. unsupported kinds, unknown-with-value)       | yes                            |
| ARCH-001 | duplicate resource id                                                        | yes                            |
| ARCH-002 | relationship endpoint missing                                                | yes                            |
| ARCH-003 | relationship type not allowed for the kinds, or self-relationship            | yes                            |
| ARCH-004 | missing or invalid parent                                                    | yes                            |
| ARCH-005 | circular placement or `depends_on` cycle                                     | yes                            |
| ARCH-006 | required property missing/unknown/rejected                                   | yes                            |
| ARCH-007 | property not in catalog                                                      | yes                            |
| ARCH-008 | high-impact value is `proposed`/`inferred` — needs user approval             | yes (approval resolves)        |
| ARCH-009 | property value has wrong type / enum                                         | yes                            |
| ARCH-010 | resource, connection or note mapped from an imported diagram awaiting review | yes (approve or resolve)       |
| SEC-001  | database `publicly_accessible` or in a public subnet                         | yes unless explicitly approved |

Findings carry a deterministic id (`RULE:subject`), severity, affected resources, message, evidence,
remediation, `blocking`, and `requiresApproval`. Same input → same findings in the same order.
`generatable` is true only when no blocking finding remains.

## 7. Versioning

`schemaVersion` changes on breaking schema changes; documents are migrated forward by explicit,
tested functions. Each approved change yields a new `version`; history is never rewritten.
