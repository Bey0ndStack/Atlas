# ADR-0020: Single-instance AWS deployment for development and first customers

**Status:** Accepted · 2026-12-12 · Owner decision (chat, 2026-12-12) · Relates to [ADR-0012](0012-nextjs-nestjs-hybrid.md)
(web + API) and [ADR-0016](0016-knowledge-base-pgvector.md) (pgvector).

## Context

Atlas has never run outside a developer machine. The owner wants the whole product running with its full
capabilities (AI agents, evaluations, RAG, Terraform generation) for development and trials, at the lowest possible
monthly cost, on the existing AWS account (no free credits left; pay as you go).

Measured on 2026-12-12 (production build, light load): the NestJS API uses about 88 MB, the Next.js server about
200 MB and PostgreSQL about 90 MB. Vercel can host only the Next.js app, and its Hobby plan is for non-commercial
use. Prices below are Frankfurt on-demand from the AWS Pricing API, 730 hours per month.

| Option                                       | Monthly (USD)  |
| -------------------------------------------- | -------------- |
| Lightsail 2 GB bundle                        | about 12       |
| **EC2 t4g.small + Elastic IP + 30 GB gp3**   | **about 20.5** |
| ECS Fargate + RDS (t4g.micro) + ALB, minimum | about 65 to 80 |
| Multi-AZ RDS, NAT gateway, several tasks     | 150 and up     |

## Decision

Run everything on **one EC2 instance (t4g.small, Arm)** with Docker Compose: Caddy (automatic TLS), the web app, the
API (which also runs the knowledge-base worker), and PostgreSQL with pgvector in a container. Infrastructure is
Terraform in `infra/terraform`; deployment is a GitHub Actions workflow that builds images, pushes them to ECR and
rolls them out through SSM Run Command. AWS access from GitHub uses OIDC; no AWS keys are stored.

- No SSH. Access is SSM Session Manager. Containers cannot reach the instance credentials (IMDSv2, hop limit 1).
- Secrets live in SSM Parameter Store (SecureString), outside Terraform state; AUTH_SECRET and the database
  password are generated on first deploy.
- Nightly `pg_dump` to S3 (30 days), plus a dump before every deploy and before a restore.
- A host name is not required: without a domain, the app is served at `<elastic-ip>.sslip.io` with a real
  certificate. A domain can be added later by setting one variable.
- The instance type is a variable. `t3a.small` (x86, about 22 USD per month) is the fallback if emulated Arm image
  builds in CI prove too slow; the CI platform is a repository variable.

## Consequences

- One machine is a single point of failure: an instance or disk failure means downtime until it is recreated and the
  latest dump is restored. This is acceptable for development and trials, not for paying customers with an SLA.
- Rate limiting is in process (`docs/DEPLOYMENT.md`), which is correct only for a single instance.
- Migrations run before the new containers start and are not rolled back with the images; migrations must stay
  backward compatible for one release.
- Moving to ECS and RDS later reuses the same images; only `infra/` changes.
- Nothing in `infra/` has been applied to an AWS account at the time of writing. Terraform is checked in CI with
  `terraform validate`, `fmt` and checkov, which does not prove that an apply succeeds.
