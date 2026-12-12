# Deploying Atlas and what the owner must provide

**Verified on 2026-12-12.** Sources: `infra/`, `docs/DEPLOYMENT.md`, ADR-0020, the AWS Pricing API (Frankfurt, on demand), a read-only survey of the AWS account, Vercel and Azure documentation fetched on 2026-12-11/12.

## Decision (owner, 2026-12-12): one EC2 instance on AWS

`t4g.small` (Arm, 2 vCPU, 2 GiB) in `eu-central-1` running Docker Compose: Caddy (TLS), web, API + knowledge worker, PostgreSQL with pgvector. **About 20.5 USD per month** (instance 14.02 + public IPv4 3.65 + 30 GB gp3 2.86); AI model calls are billed separately by the model provider. `t3a.small` (x86) is the fallback, about 22.3 USD, selected by two repository variables.

**State (2026-12-12): applied and live** at `https://3-65-141-60.sslip.io` (Caddy + Let's Encrypt on an IP-based hostname; no custom domain). Last roll out: `main` `f27cbb9` (success, 2026-12-12); before it the image tag was `3752ab46c2a5`. Resources created by hand in the owner's account for Atlas, all `atlas-*`: the bootstrap stack, an IAM user for SES SMTP credentials, and SSM parameters under `/atlas/prod/env/` (including the AI key as a SecureString). SES is in sandbox mode. Not re-probed on 2026-12-12 ~12:30.

Before it was applied, CI ran real `terraform fmt/init/validate`, checkov, cfn-lint, shellcheck, `docker compose config`, `caddy validate`, and confirmed `pgvector/pgvector:pg17` and `caddy:2-alpine` have arm64 and amd64 images. Never exercised: an apply, the QEMU Arm image build time, SES delivery, certificate issuance, the restore script.

### Steps (details in `infra/README.md`)

1. Owner (admin, not root): deploy `infra/bootstrap/bootstrap.yaml` (state bucket + `atlas-terraform` OIDC role). Free.
2. Set repository variables `AWS_TERRAFORM_ROLE_ARN`, `TF_STATE_BUCKET` (optional `ATLAS_DOMAIN`, `ATLAS_ALERT_EMAIL`, `ATLAS_SES_IDENTITY`).
3. Actions → Infra → `plan`, then `apply` (this is when the monthly cost starts).
4. Set `AWS_DEPLOY_ROLE_ARN` (a Terraform output). Put SMTP and AI keys in SSM Parameter Store under `/atlas/prod/env/` (never in the repo, chat or Terraform).
5. Actions → Deploy. Then `kb.sh seed` and `kb.sh ingest` on the instance through SSM Session Manager.

### Facts about the AWS account (2026-12-12, read-only)

- The session reaches the account as the **root user** (recommend an admin IAM role instead). Plan type PAID, **0 USD credits**. No EC2 or RDS in any of the 17 enabled regions; no S3 buckets. `me-south-1` and `me-central-1` are not enabled; Frankfurt is the nearest enabled region to Egypt.
- It already has the GitHub OIDC provider and roles/users of **other projects**. Atlas references the OIDC provider and creates only `atlas-*` resources. Do not modify or reuse the others (create new SES SMTP credentials for Atlas).
- The default VPC exists in `eu-central-1`; `t4g.small` is offered in all three AZs.

### Measured memory (production build, light load, 2026-12-12)

API ≈ 88 MB, web ≈ 200 MB (static pages only; the web server cannot start in production without SMTP settings), PostgreSQL ≈ 87 MB: about 375 MB for the app processes. A 1 GB machine is too tight; 2 GB with a 2 GB swapfile is comfortable.

### Cost comparison (Frankfurt, 730 h per month)

| Option                                                    | USD per month     |
| --------------------------------------------------------- | ----------------- |
| Lightsail 1 GB / 2 GB / 4 GB                              | about 7 / 12 / 24 |
| **EC2 t4g.small + IPv4 + 30 GB gp3 (chosen)**             | **20.5**          |
| ECS Fargate (0.5 vCPU, 1 GB) + RDS t4g.micro + ALB + IPv4 | about 65 to 80    |
| Production shape (Multi-AZ RDS, NAT, several tasks)       | 150 and up        |

Azure free account: 200 USD credit for 30 days only, then a pay-as-you-go upgrade is required to keep the 12-month free services; not chosen.

## Vercel (alternative, not chosen)

- Vercel hosts only the Next.js web app; the NestJS API and PostgreSQL/pgvector need separate hosting. Sandbox egress blocks `api.vercel.com`.
- **Hobby is "personal or non-commercial" only** (Terms §4, page updated 2026-10-19); a SaaS that charges customers needs Pro or another host.
- `ATLAS_API_URL` is read in `rewrites()` at **build time**, and server pages also check it at runtime.

## Blockers and caveats

- Mail: implemented (#136) and unit-tested with a mocked `nodemailer`; the first real send (SES) is untested. SES needs a verified sender and production access.
- Single instance: no HA; migrations are not rolled back with the images; rate limiting is in process.
- Still open from `docs/DEPLOYMENT.md`: CSP/HSTS in the app (Caddy adds HSTS), monitoring and error reporting, security review, a tested restore.
- Infrastructure deployments of Atlas itself require explicit approval from BeyondStack owners (given in chat on 2026-12-12 for this design; applying still needs a confirmed cost).

## Everything that needs the owner

Run the bootstrap (or authorise Claude to) · repository variables · mail identity and SMTP credentials · AI provider keys (#98) · a domain (optional) · payment provider (#89, #103) · GitHub App (#85–#87) · AWS sandbox account for `terraform plan` (#102) · OAuth apps (#37) · repository plan for branch protection (#17) · an independent retrieval-evaluation set (#118) · **rotating the Anthropic key pasted into chat on 2026-12-11**.
