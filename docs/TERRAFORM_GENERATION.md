# Terraform Generation

**Status: design only (Milestone 6).** The resource catalog and the validator that gates generation exist
today; the generator and runner do not.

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
