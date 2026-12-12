# Atlas infrastructure (single EC2 instance)

Runs the whole product on one `t4g.small` in Frankfurt: Caddy (TLS), web, API (+ knowledge-base worker) and
PostgreSQL with pgvector. Decision and trade-offs: [ADR-0020](../docs/adr/0020-single-instance-aws-deployment.md).

> **Status:** this stack was applied once to the owner's account and served the live site. CI checks the files
> (`terraform validate`, `fmt`, checkov, cfn-lint, shellcheck, compose and Caddy validation, script tests), which does
> not prove an apply succeeds on a different account. Creating resources costs money (see Cost). Read each plan
> before applying. To remove everything or build it again use `infra/scripts` (see "Tear down and rebuild").

```
infra/
  bootstrap/bootstrap.yaml   CloudFormation: Terraform state bucket + the role the Infra workflow assumes (once)
  terraform/                 EC2, Elastic IP, security group, IAM, ECR, S3, SSM config, OIDC deploy role, budget, SES
  deploy/                    what runs on the instance: compose.prod.yaml, Caddyfile, bin/*.sh, test/
  scripts/                   bootstrap.sh (build everything from nothing), teardown.sh (delete everything Atlas owns)
.github/workflows/infra.yml  validate on PRs; plan/apply on demand
.github/workflows/deploy.yml build → ECR → roll out through SSM (after CI passes on main)
```

## One-time setup

1. **Bootstrap** (account owner, once; use an admin IAM user or role, not the root user). In CloudShell, with this
   repository cloned:
   ```sh
   aws cloudformation deploy --stack-name atlas-bootstrap --region eu-central-1 \
     --template-file infra/bootstrap/bootstrap.yaml --capabilities CAPABILITY_NAMED_IAM
   aws cloudformation describe-stacks --stack-name atlas-bootstrap --region eu-central-1 \
     --query 'Stacks[0].Outputs' --output table
   ```
   It creates the state bucket `atlas-tfstate-<account>` and the role `atlas-terraform`. It assumes the account
   already has the GitHub OIDC provider (`token.actions.githubusercontent.com`); this account does. The role has
   administrator access because Terraform creates IAM roles; only runs of this repository in the `infra` GitHub
   environment can assume it.
2. **GitHub repository variables** (Settings → Secrets and variables → Actions → Variables):

   | Variable                    | Value                                                        |
   | --------------------------- | ------------------------------------------------------------ |
   | `AWS_TERRAFORM_ROLE_ARN`    | `TerraformRoleArn` output                                    |
   | `TF_STATE_BUCKET`           | `StateBucketName` output                                     |
   | `ATLAS_ALERT_EMAIL`         | optional: e-mail for budget alerts                           |
   | `ATLAS_DOMAIN`              | optional: your host name; empty uses `<elastic-ip>.sslip.io` |
   | `ATLAS_SES_IDENTITY`        | optional: SES sender domain or address to create             |
   | `ATLAS_OIDC_SUBJECT_PREFIX` | optional: see the note below                                 |

   If the first run fails with `Could not assume role with OIDC`, GitHub is sending its immutable subject claim
   (`repo:OWNER@OWNER_ID/REPO@REPO_ID:environment:infra`) instead of `repo:OWNER/REPO:environment:infra`. The denied
   `AssumeRoleWithWebIdentity` event in CloudTrail (`userName`) shows the exact value. Pass its part before
   `:environment:` as the stack parameter `GitHubSubjectPrefix` (update the stack) and as the repository variable
   `ATLAS_OIDC_SUBJECT_PREFIX`; Terraform then uses it for the deploy role too.

3. **Create the infrastructure**: Actions → Infra → Run workflow → `plan`, read it, run again with `apply`. The
   summary lists the outputs. Set one more variable from them: `AWS_DEPLOY_ROLE_ARN` = `deploy_role_arn`.
   If you use your own domain, point an `A` record at `public_ip` (or set `ATLAS_ROUTE53_ZONE_ID`).
4. **Secrets and mail** (from CloudShell or any shell with AWS access). Every SecureString under
   `/atlas/prod/env/` becomes an environment variable of the containers, so adding a provider later needs no code
   change. `AUTH_SECRET` and `POSTGRES_PASSWORD` are generated on the first deploy; do not create them.
   ```sh
   put() { aws ssm put-parameter --region eu-central-1 --type SecureString --overwrite --name "/atlas/prod/env/$1" --value "$2"; }
   put SMTP_HOST email-smtp.eu-central-1.amazonaws.com
   put SMTP_USER <smtp-username>
   put SMTP_PASSWORD <smtp-password>
   put MAIL_FROM 'Atlas <no-reply@your-domain>'
   put ATLAS_AI_ENABLED true
   put ANTHROPIC_API_KEY <key>          # never commit or paste keys into chat or issues
   put ANTHROPIC_MODEL <model id>       # a provider is enabled only when both key and model are set
   ```
   Amazon SES: verify the sender (domain or address) in the SES region, create a **new** IAM user for Atlas (do not
   reuse another project's) allowed `ses:SendRawEmail` on that identity, and request production access; in the SES
   sandbox mail goes only to verified addresses. Instead of a pre-computed `SMTP_PASSWORD` you can store the IAM user's
   secret access key as `SMTP_SECRET_ACCESS_KEY` (with `SMTP_USER` = the access key id and `SMTP_HOST` =
   `email-smtp.<region>.amazonaws.com`): `render-env.sh` derives the SMTP password on the instance and the raw secret never
   reaches a container. Values must not contain a single quote or a newline.
5. **Deploy**: Actions → Deploy → Run workflow (it also runs after every green CI run on `main`). The first run
   builds Arm images under emulation and can take 20 minutes or more; later runs reuse the build cache. The job
   ends by calling `https://<host>/api/health` and `/api/v1/health`.
6. **Load the knowledge base** (needs outbound HTTPS from the instance):
   ```sh
   aws ssm start-session --target <instance_id>
   sudo /opt/atlas/bin/kb.sh seed && sudo /opt/atlas/bin/kb.sh ingest
   ```

## Operations

| Task                  | How                                                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell on the instance | `aws ssm start-session --target <instance_id>` (no SSH, no open port 22)                                                                                         |
| Logs                  | `cd /opt/atlas && sudo docker compose --env-file .env -f compose.prod.yaml logs -f web api`                                                                      |
| Back up now           | `sudo /opt/atlas/bin/backup.sh manual` (nightly at about 01:15 UTC by `atlas-backup.timer`, kept 30 days)                                                        |
| Restore               | `sudo /opt/atlas/bin/restore.sh latest --yes` (replaces the database; takes a safety dump first)                                                                 |
| Roll back             | Deploy an earlier commit with the workflow. The script also rolls back by itself if the new tag is not healthy within 5 minutes. Migrations are not reverted.    |
| Rotate a secret       | `put NAME value` (step 4), then run the Deploy workflow; changing `POSTGRES_PASSWORD` later needs a manual `ALTER USER` first                                    |
| Change a setting      | Edit the repository variable, run Infra (`plan`, `apply`)                                                                                                        |
| Switch to x86         | Variables `ATLAS_INSTANCE_TYPE=t3a.small` and `DOCKER_PLATFORM=linux/amd64`, then Infra apply (replaces the instance; restore the latest dump) and Deploy        |
| Tear down             | `infra/scripts/teardown.sh` (below), or set `protect_instance = false`, apply, then `terraform destroy`; the bootstrap state bucket is retained by the template. |

## Cost (Frankfurt, on demand, 730 h per month, AWS Pricing API 2026-12-12)

| Item                                                            | USD per month    |
| --------------------------------------------------------------- | ---------------- |
| EC2 t4g.small (0.0192 per hour)                                 | 14.02            |
| Public IPv4 address (0.005 per hour)                            | 3.65             |
| 30 GB gp3 root volume (0.0952 per GB)                           | 2.86             |
| **Subtotal**                                                    | **20.53**        |
| ECR storage (0.10 per GB), S3 dumps, SSM, logs                  | cents to about 1 |
| Outbound data beyond the free allowance, SES messages, a domain | not included     |

AI model calls are billed by the model provider on your key, not by AWS, and can exceed the hosting cost.
`t3a.small` (0.0216 per hour) would make the subtotal about 22.3.

## Security notes

- No inbound port except 80 and 443; no SSH. Instance credentials are IMDSv2-only and unreachable from containers.
- The deploy role can only push to the three ECR repositories, upload release bundles, read the config parameters and
  run commands on this one instance. It is assumable only from the `production` GitHub environment of this repository.
- The Terraform role is administrator-level by design (see step 1). If you can enable required reviewers on the
  `infra` environment (a paid GitHub plan for private repositories), do so.
- Secrets are in SSM, not in Terraform state or the repository. `render-env.sh` never prints them.
- The instance holds the only copy of the database between nightly dumps. Treat it as a development stack.

## Tear down and rebuild

Two scripts cover the whole life cycle from a shell with admin credentials on the account (`aws`, `gh`, `jq`,
`curl`). Both print every command and change nothing unless given `--apply`; both hide the account id (`<ACCT>`).

```sh
infra/scripts/teardown.sh                                   # dry run: lists what Atlas owns on the account
infra/scripts/teardown.sh --apply --confirm <phrase>        # deletes it (phrase printed by the dry run)
infra/scripts/bootstrap.sh                                  # dry run of the rebuild
infra/scripts/bootstrap.sh --apply --seed-knowledge         # rebuild: stack, variables, infra, secrets, deploy
```

`teardown.sh` is irreversible and addresses resources by exact name only: the instance and Elastic IP tagged
`Project=atlas`/`Name=atlas-prod`, `atlas-prod-*` IAM roles and instance profile, ECR repositories `atlas/*`, the data
bucket `atlas-prod-<account>` (all object versions: the database dumps), SSM parameters under `/atlas/prod`, the budget,
the `atlas-prod-ses-smtp` IAM user, and the `atlas-bootstrap` stack with the state bucket. It takes a last database dump
on the instance first (`--no-final-backup` skips it) and can copy all dumps to a local folder (`--download-backups DIR`).
`--keep-secrets` keeps the SSM secrets and the SMTP user; `--keep-bootstrap` keeps the stack and state bucket and only
removes the state file. It never touches the account's GitHub OIDC provider, SES identities, Route 53 records, GitHub
variables or anything not named after Atlas.

`bootstrap.sh` creates the bootstrap stack, sets the repository variables, runs the Infra workflow (plan, you type
`apply`, apply), stores secrets in SSM from `ATLAS_SECRET_<NAME>` environment variables or a hidden prompt (never printed or put
on a command line), then runs the Deploy workflow and checks `/api/health`. The first deploy builds Arm images under
emulation (20 minutes or more). After a teardown the database is empty: restore a dump with
`restore.sh` (upload it to `s3://<new bucket>/backups/` first) or start fresh and run `kb.sh seed` and `kb.sh ingest`
(`--seed-knowledge` does that). The scripts are tested against a fake AWS in CI (`infra/scripts/test`), which does not
replace running the dry run first.
