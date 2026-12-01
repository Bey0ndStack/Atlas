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

Since M5 these rules live in the **rule registry** (`packages/domain/src/rules`, [ADR-0015](adr/0015-deterministic-rule-registry.md)) together with policy rules
that use requirement facts (availability target, exposure, data classification) from decided requirements only:

| Rule    | Checks                                                                                                                                                                                                                           | Default                       |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| SEC-002 | **Storage buckets block public access** — S3 buckets keep all four Block Public Access settings on unless public access is intended.                                                                                             | high, blocking, overridable   |
| SEC-003 | **No unrestricted inbound access** — Security groups do not accept traffic from anywhere (0.0.0.0/0, ::/0) except HTTP(S) to an internet-facing load balancer.                                                                   | high, blocking, overridable   |
| SEC-004 | **Least-privilege IAM** — IAM roles do not grant wildcard actions or administrator-level managed policies.                                                                                                                       | high, blocking, overridable   |
| SEC-005 | **Encryption at rest** — Databases are encrypted at rest; confidential or regulated data uses customer-managed keys where available.                                                                                             | high, blocking, overridable   |
| SEC-006 | **Encryption in transit** — Load balancers serve HTTPS; plain HTTP is not acceptable for confidential or regulated data.                                                                                                         | high, blocking                |
| SEC-007 | **Public exposure matches the requirements** — Nothing is reachable from the internet when the requirements say the system is internal only.                                                                                     | high, blocking                |
| SEC-008 | **Secure defaults** — Container registries scan images and use immutable tags; Kubernetes APIs are private.                                                                                                                      | low, non-blocking             |
| NET-001 | **Subnet tier matches routing** — Public subnets route to an internet gateway; private subnets do not.                                                                                                                           | high, blocking                |
| NET-002 | **NAT gateways in public subnets** — A NAT gateway must sit in a public subnet to reach the internet.                                                                                                                            | high, blocking                |
| NET-003 | **Gateways and routes are connected** — VPCs with public subnets have an internet gateway; route tables route via gateways of their own VPC; NAT gateways are used.                                                              | high, blocking                |
| NET-004 | **Load balancer placement** — Application Load Balancers span at least two Availability Zones; internet-facing ones use public subnets.                                                                                          | high, blocking, always on     |
| NET-005 | **Compute in private subnets** — Application compute runs in private subnets behind the load balancer, not in public subnets.                                                                                                    | medium, blocking, overridable |
| NET-006 | **Private subnets have egress where compute needs it** — Private subnets that run compute have an outbound route (NAT) so images and updates can be pulled.                                                                      | medium, non-blocking          |
| AV-001  | **Multiple Availability Zones when availability matters** — When the requirements ask for high or mission-critical availability, compute and data span at least two Availability Zones (three recommended for mission-critical). | high, blocking, overridable   |
| AV-002  | **Database redundancy** — Databases run Multi-AZ and keep automated backups when availability matters.                                                                                                                           | high, blocking, overridable   |
| AV-003  | **No single compute instance** — Services keep at least two running copies when availability matters.                                                                                                                            | high, blocking, overridable   |
| AV-004  | **Zonal NAT gateways** — With high availability, each Availability Zone with private compute has its own NAT gateway.                                                                                                            | medium, non-blocking          |
| DEP-001 | **Required dependencies present** — Services, load balancers and node groups have the resources they cannot run without.                                                                                                         | high, blocking, always on     |

Generated from `describeRules()`. A hit may raise severity or make a finding non-overridable (e.g. SSH/RDP open to the internet, public buckets with confidential data); requirement-dependent rules report `insufficient_information` while the requirement is unknown.

Findings carry a deterministic id (`RULE:subject`), rule id and version, category, assessment
(`violation` / `recommendation` / `insufficient_information`), severity, affected resources, message, evidence,
remediation, references, `blocking`, `overridable` and override state. Organizations may disable policy rules
(audited); structural and provenance rules are always on. An override (`override_finding`, reason ≥ 10 chars) is
stored in `ir.overrides` with the rule version and an evidence hash; it clears `blocking` only while both are
unchanged and never modifies resources. Same input → same findings in the same order. `generatable` is true only
when no blocking finding remains.

## 7. Versioning

`schemaVersion` changes on breaking schema changes; documents are migrated forward by explicit,
tested functions. Each approved change yields a new `version`; history is never rewritten.
