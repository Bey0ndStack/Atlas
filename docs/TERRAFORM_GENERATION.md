# Terraform Generation

**Status: Milestone 6 started.** The resource catalog, the validator that gates generation and, since session 9,
the **generator core with the network layer** exist (`packages/domain/src/terraform`). Compute and data templates,
the API route, the UI and the isolated runner do not.

## 1. Contract

- Input: an **approved** Architecture IR version with no blocking findings (`generatable === true`).
- Output: a Terraform HCL tree for the AWS provider, deterministic for identical
  (IR version, generator version) — byte-for-byte, covered by golden-file tests.
- The LLM is not involved. Each catalog kind has a typed template; properties map 1:1; unresolved
  properties block generation instead of falling back to defaults.

## 2. Initial resource scope

Matches the catalog: VPC, subnets, route tables, internet gateway, NAT gateway, security groups, ALB,
ECS cluster/service/task definition (Fargate), RDS PostgreSQL, S3, IAM roles. Additional resources are
added to the catalog, templates and tests together.

## 3. Output layout (planned)

```
versions.tf   providers + required_version + aws "~> 6.0"
main.tf       module wiring
variables.tf  environment-specific inputs (no secrets with defaults)
outputs.tf
locals.tf     naming convention: <project>-<env>-<resource id>
modules/network, modules/compute, modules/data
README.md     generated explanation, assumptions, how to run plan
```

## 4. Validation pipeline

`terraform fmt -check` → `terraform init -backend=false` → `terraform validate` → `tflint` → `checkov`,
executed in the isolated runner ([ADR-0008](adr/0008-isolated-terraform-runner.md)): pinned tool versions,
temporary workspace, CPU/memory/time limits, network restricted to a provider mirror, no application
secrets, guaranteed cleanup. Tool output is normalized into findings.

## 5. Never

No `terraform apply`, ever, from Atlas automatically. `plan` (later) runs only with explicit user
authorization and user-scoped credentials, with destructive changes highlighted.

## 6. What exists today (session 9)

- `generateTerraform({ ir, approved })` is a pure function in `packages/domain/src/terraform`. It re-runs the validator,
  returns every blocker it finds (not approved, blocking findings, kinds with no template, relationships with no
  mapping, unresolved properties, duplicate relationship ids) and otherwise returns the file tree.
- Templates exist for `aws.vpc`, `aws.internet_gateway`, `aws.subnet`, `aws.nat_gateway` and `aws.route_table`, plus
  `routes_via` (written as the default route `0.0.0.0/0`) and `associated_with`. A NAT gateway implies an Elastic IP.
  An architecture containing any other kind is **refused**, never partially generated.
- Output is byte-stable: a golden tree under `golden/network-example/`, order-independence and repeat-run tests. IR text
  is escaped, so a value cannot inject HCL (tested).
- **Not verified:** the output has not been run through `terraform fmt`, `validate`, TFLint or Checkov, because the build
  environment has none of them. Formatting follows `terraform fmt` rules by construction; treat it as unconfirmed until
  the isolated runner (RUN-01) exists or someone runs it by hand.
- Generator policy, not IR properties: `required_version >= 1.6.0` and the choice to give each NAT gateway its own Elastic IP.
