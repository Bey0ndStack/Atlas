#!/usr/bin/env bash
# Creates Atlas on an AWS account from nothing: the bootstrap stack, the GitHub repository variables, the
# infrastructure (through the Infra workflow), the secrets in SSM, and the first deploy.
#
# It prints every command and does nothing unless you pass --apply. Secrets are read from the environment
# (ATLAS_SECRET_<NAME>) or typed without echo; they are never printed, logged or put on a command line.
#
#   infra/scripts/bootstrap.sh                          # dry run: shows the plan
#   infra/scripts/bootstrap.sh --apply                  # creates everything (costs about 20.5 USD per month)
#   infra/scripts/bootstrap.sh --apply --seed-knowledge # also loads the knowledge base after the deploy
#
# Needs: aws (admin credentials, not the root user), gh (logged in, with access to the repository), jq, curl.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=infra/scripts/lib.sh
. "$here/lib.sh"

region="${AWS_REGION:-eu-central-1}"
repo="${ATLAS_GITHUB_REPOSITORY:-Bey0ndStack/Atlas}"
prefix="atlas"
environment="prod"
seed_knowledge=0
skip_secrets=0
assume_yes=0
stack="atlas-bootstrap"

usage() {
  sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
  cat << 'USAGE'

Options:
  --apply              make the changes (default is a dry run)
  --region REGION      AWS region (default eu-central-1)
  --repo OWNER/REPO    GitHub repository (default Bey0ndStack/Atlas)
  --seed-knowledge     load the documentation knowledge base after the deploy
  --skip-secrets       do not create SSM parameters (do it later, see infra/README.md step 4)
  --yes                do not ask before the Terraform apply
Optional repository variables are taken from the environment when set:
  ATLAS_ALERT_EMAIL ATLAS_DOMAIN ATLAS_SES_IDENTITY ATLAS_OIDC_SUBJECT_PREFIX ATLAS_INSTANCE_TYPE
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) DRY_RUN=0 ;;
    --region) region="${2:?--region needs a value}"; shift ;;
    --repo) repo="${2:?--repo needs a value}"; shift ;;
    --seed-knowledge) seed_knowledge=1 ;;
    --skip-secrets) skip_secrets=1 ;;
    --yes) assume_yes=1 ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
  shift
done
export DRY_RUN
validate_name_part prefix "$prefix"
validate_name_part environment "$environment"
[[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "--repo must look like OWNER/REPO"
export AWS_REGION="$region" AWS_DEFAULT_REGION="$region"

need aws gh jq curl
acct=$(account_id)
ACCT_REDACT="$acct"
say "Account $(mask_account "$acct"), region $region, repository $repo"
[ "$DRY_RUN" = "1" ] && say "DRY RUN: nothing will be changed. Re-run with --apply."
gh auth status > /dev/null 2>&1 || die "gh is not logged in (gh auth login)"

# 1. The bootstrap template assumes the GitHub OIDC provider exists. It is shared by every project on the account,
#    so this script never creates or changes it.
if ! aws iam list-open-id-connect-providers --query 'OpenIDConnectProviderList[].Arn' --output text \
  | grep -q 'oidc-provider/token.actions.githubusercontent.com'; then
  die "the account has no GitHub OIDC provider. Create it once yourself (it is shared by all projects):
  aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com"
fi

# 2. Bootstrap stack: Terraform state bucket + the role the Infra workflow assumes.
root=$(cd "$here/../.." && pwd)
run aws cloudformation deploy --stack-name "$stack" --region "$region" \
  --template-file "$root/infra/bootstrap/bootstrap.yaml" --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset
if [ "$DRY_RUN" = "0" ]; then
  outputs=$(aws cloudformation describe-stacks --stack-name "$stack" --region "$region" --query 'Stacks[0].Outputs' --output json)
  role_arn=$(jq -r '.[] | select(.OutputKey == "TerraformRoleArn") | .OutputValue' <<< "$outputs")
  state_bucket=$(jq -r '.[] | select(.OutputKey == "StateBucketName") | .OutputValue' <<< "$outputs")
  [ -n "$role_arn" ] && [ -n "$state_bucket" ] || die "bootstrap stack outputs are missing"
else
  role_arn="<TerraformRoleArn>"
  state_bucket="<StateBucketName>"
fi

# 3. Repository variables (not secrets: role ARNs and bucket names are not credentials).
setvar() { run gh variable set "$1" --repo "$repo" --body "$2"; }
setvar AWS_REGION "$region"
setvar AWS_TERRAFORM_ROLE_ARN "$role_arn"
setvar TF_STATE_BUCKET "$state_bucket"
for name in ATLAS_ALERT_EMAIL ATLAS_DOMAIN ATLAS_SES_IDENTITY ATLAS_OIDC_SUBJECT_PREFIX ATLAS_INSTANCE_TYPE; do
  value="${!name:-}"
  [ -n "$value" ] && setvar "$name" "$value"
done

# 4. Infrastructure through the Infra workflow (plan first, then apply after you have read the plan).
wait_for_run() {
  local workflow="$1" id
  sleep "${ATLAS_POLL_DELAY:-8}"
  id=$(gh run list --repo "$repo" --workflow "$workflow" --limit 1 --json databaseId --jq '.[0].databaseId')
  gh run watch "$id" --repo "$repo" --exit-status
}
run gh workflow run infra.yml --repo "$repo" -f action=plan
if [ "$DRY_RUN" = "0" ]; then
  wait_for_run infra.yml
  say "Read the plan in the run above (Actions > Infra)."
  if [ "$assume_yes" != "1" ]; then
    printf 'Apply it? This creates billable resources (about 20.5 USD per month). Type "apply" to continue: '
    read -r answer
    [ "$answer" = "apply" ] || die "stopped before apply"
  fi
fi
run gh workflow run infra.yml --repo "$repo" -f action=apply
[ "$DRY_RUN" = "0" ] && wait_for_run infra.yml

# The deploy role is created by Terraform with a fixed name.
deploy_role_name="${prefix}-${environment}-github-deploy"
if [ "$DRY_RUN" = "0" ]; then
  deploy_arn=$(aws iam get-role --role-name "$deploy_role_name" --query Role.Arn --output text)
else
  deploy_arn="<arn of $deploy_role_name>"
fi
setvar AWS_DEPLOY_ROLE_ARN "$deploy_arn"

# 5. Secrets. Every SecureString under /atlas/prod/env/ becomes an environment variable of the containers.
put_secret() {
  local name="$1" value="$2"
  case "$value" in *"'"* | *$'\n'*) die "$name must not contain a single quote or a newline" ;; esac
  printf '+ aws ssm put-parameter --type SecureString --name /%s/%s/env/%s --value <hidden>\n' "$prefix" "$environment" "$name"
  if [ "$DRY_RUN" = "0" ]; then
    # The value goes through stdin so it never appears in a process list.
    printf '%s' "$value" | aws ssm put-parameter --type SecureString --overwrite \
      --name "/$prefix/$environment/env/$name" --value file:///dev/stdin > /dev/null
  fi
}
ask_secret() {
  local name="$1" label="$2" hidden="$3" var="ATLAS_SECRET_$1" value
  value="${!var:-}"
  if [ -z "$value" ] && [ -t 0 ] && [ "$DRY_RUN" = "0" ]; then
    if [ "$hidden" = "1" ]; then
      printf '%s (empty to skip): ' "$label"; read -rs value; printf '\n'
    else
      printf '%s (empty to skip): ' "$label"; read -r value
    fi
  fi
  printf '%s' "$value"
}
if [ "$skip_secrets" = "0" ]; then
  api_key=$(ask_secret ANTHROPIC_API_KEY "Anthropic API key" 1)
  model=$(ask_secret ANTHROPIC_MODEL "Anthropic model id" 0)
  smtp_host=$(ask_secret SMTP_HOST "SES SMTP host (empty: email-smtp.${ATLAS_SES_REGION:-$region}.amazonaws.com)" 0)
  smtp_user=$(ask_secret SMTP_USER "SES SMTP user (IAM access key id)" 0)
  smtp_secret=$(ask_secret SMTP_SECRET_ACCESS_KEY "SES IAM secret access key" 1)
  mail_from=$(ask_secret MAIL_FROM "Sender, e.g. Atlas <no-reply@your-domain>" 0)
  if [ -n "$api_key" ] && [ -n "$model" ]; then
    put_secret ANTHROPIC_API_KEY "$api_key"
    put_secret ANTHROPIC_MODEL "$model"
    put_secret ATLAS_AI_ENABLED true
  else
    say "No Anthropic key and model given: AI features stay off until you add them (infra/README.md step 4)."
  fi
  if [ -n "$smtp_user" ] && [ -n "$smtp_secret" ]; then
    put_secret SMTP_HOST "${smtp_host:-email-smtp.${ATLAS_SES_REGION:-$region}.amazonaws.com}"
    put_secret SMTP_USER "$smtp_user"
    put_secret SMTP_SECRET_ACCESS_KEY "$smtp_secret"
    [ -n "$mail_from" ] && put_secret MAIL_FROM "$mail_from"
  else
    say "No SMTP credentials given: e-mail stays off until you add them."
  fi
fi

# 6. First deploy (builds Arm images under emulation: 20 minutes or more the first time).
run gh workflow run deploy.yml --repo "$repo"
[ "$DRY_RUN" = "0" ] && wait_for_run deploy.yml

if [ "$DRY_RUN" = "0" ]; then
  ip=$(aws ec2 describe-addresses --filters "Name=tag:Project,Values=$prefix" --query 'Addresses[0].PublicIp' --output text)
  host="${ATLAS_DOMAIN:-${ip//./-}.sslip.io}"
  say "Health: $(curl -fsS --max-time 20 "https://$host/api/health" || echo 'not answering yet')"
  say "URL: https://$host"
  if [ "$seed_knowledge" = "1" ]; then
    instance=$(aws ec2 describe-instances --filters "Name=tag:Project,Values=$prefix" "Name=instance-state-name,Values=running" \
      --query 'Reservations[0].Instances[0].InstanceId' --output text)
    cmd=$(aws ssm send-command --instance-ids "$instance" --document-name AWS-RunShellScript \
      --parameters 'commands=["/opt/atlas/bin/kb.sh seed && /opt/atlas/bin/kb.sh ingest"]' --query Command.CommandId --output text)
    say "Knowledge base loading started (SSM command $cmd); it continues on the instance."
  fi
else
  say "Dry run finished. Review the commands above, then re-run with --apply."
fi
