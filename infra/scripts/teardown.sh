#!/usr/bin/env bash
# Deletes everything Atlas owns on the current AWS account, and nothing else. Irreversible.
#
# It is a dry run unless you pass --apply AND --confirm <phrase>; the phrase is printed by the dry run and ends in
# the last four digits of the account id, so it cannot be copied from an older run against another account.
# Every resource is addressed by its exact name (atlas-prod-*, atlas/* in ECR, the atlas-bootstrap stack, the
# /atlas/prod SSM tree) and Terraform-managed ones also by the Project=atlas tag. Other projects on the account
# (the shared GitHub OIDC provider, their roles, users, buckets, SES identities) are never listed or touched.
#
#   infra/scripts/teardown.sh                                  # dry run: lists what would be deleted
#   infra/scripts/teardown.sh --apply --confirm <phrase>       # deletes it
#
# Build it back with infra/scripts/bootstrap.sh.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=infra/scripts/lib.sh
. "$here/lib.sh"

region="${AWS_REGION:-eu-central-1}"
prefix="atlas"
environment="prod"
confirm=""
backup_dir=""
final_backup=1
keep_secrets=0
keep_bootstrap=0

usage() {
  cat << 'USAGE'
Usage: infra/scripts/teardown.sh [options]

  --apply                 make the changes (default is a dry run that only lists them)
  --confirm PHRASE        required with --apply; the dry run prints the exact phrase
  --region REGION         AWS region of the stack (default eu-central-1)
  --download-backups DIR  copy the database dumps from the data bucket to DIR before deleting it
  --no-final-backup       do not take a last database dump on the instance first
  --keep-secrets          keep /atlas/prod/env/* in SSM and the SES SMTP IAM user (bootstrap.sh can reuse them)
  --keep-bootstrap        keep the atlas-bootstrap stack, its Terraform role and state bucket (only the state
                          file is removed so the next apply starts clean)

Not touched in any case: the account's GitHub OIDC provider, SES identities, Route 53 records, GitHub variables
and anything not named after Atlas. Remove those yourself if you want them gone.
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) DRY_RUN=0 ;;
    --confirm) confirm="${2:?--confirm needs the phrase}"; shift ;;
    --region) region="${2:?--region needs a value}"; shift ;;
    --download-backups) backup_dir="${2:?--download-backups needs a directory}"; shift ;;
    --no-final-backup) final_backup=0 ;;
    --keep-secrets) keep_secrets=1 ;;
    --keep-bootstrap) keep_bootstrap=1 ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
  shift
done
export DRY_RUN AWS_REGION="$region" AWS_DEFAULT_REGION="$region" AWS_PAGER=""
validate_name_part prefix "$prefix"
validate_name_part environment "$environment"
need aws jq

acct=$(account_id)
ACCT_REDACT="$acct"
name="${prefix}-${environment}"
data_bucket="${name}-${acct}"
state_bucket="${prefix}-tfstate-${acct}"
stack="${prefix}-bootstrap"
ssm_root="/${prefix}/${environment}"
phrase="destroy-${name}-$(mask_account "$acct" | tr -d '…')"

say "Account $(mask_account "$acct"), region $region"

# ---- discovery (read only) -------------------------------------------------------------------------------------
instance_ids=$(aws ec2 describe-instances \
  --filters "Name=tag:Name,Values=$name" "Name=tag:Project,Values=$prefix" \
  "Name=instance-state-name,Values=pending,running,stopping,stopped,shutting-down" \
  --query 'Reservations[].Instances[].InstanceId' --output text)
eip_ids=$(aws ec2 describe-addresses --filters "Name=tag:Name,Values=$name" "Name=tag:Project,Values=$prefix" \
  --query 'Addresses[].AllocationId' --output text)
sg_ids=$(aws ec2 describe-security-groups --filters "Name=group-name,Values=${name}-web-*" "Name=tag:Project,Values=$prefix" \
  --query 'SecurityGroups[].GroupId' --output text)
ecr_repos=$(aws ecr describe-repositories \
  --query "repositories[?starts_with(repositoryName, \`${prefix}/\`)].repositoryName" --output text 2> /dev/null || true)
ssm_names=$(aws ssm get-parameters-by-path --path "$ssm_root" --recursive --query 'Parameters[].Name' --output text 2> /dev/null || true)

exists() { "$@" > /dev/null 2>&1; }
have_data_bucket=0; exists aws s3api head-bucket --bucket "$data_bucket" && have_data_bucket=1
have_state_bucket=0; exists aws s3api head-bucket --bucket "$state_bucket" && have_state_bucket=1
have_stack=0; exists aws cloudformation describe-stacks --stack-name "$stack" && have_stack=1
have_budget=0; exists aws budgets describe-budget --account-id "$acct" --budget-name "${name}-monthly" && have_budget=1
roles=()
for role in "${name}-instance" "${name}-github-deploy"; do
  exists aws iam get-role --role-name "$role" && roles+=("$role")
done
have_profile=0; exists aws iam get-instance-profile --instance-profile-name "${name}-instance" && have_profile=1
smtp_user="${name}-ses-smtp"
have_smtp_user=0; exists aws iam get-user --user-name "$smtp_user" && have_smtp_user=1

env_names=""; config_names=""
for p in $ssm_names; do
  case "$p" in
    "$ssm_root"/env/*) env_names+="$p " ;;
    *) config_names+="$p " ;;
  esac
done

say ""
say "Atlas resources found (these, and only these, will be deleted):"
[ -n "$instance_ids" ] && say "  EC2 instance(s): $instance_ids  (the database lives on its disk)"
[ -n "$eip_ids" ] && say "  Elastic IP(s): $eip_ids"
[ -n "$sg_ids" ] && say "  Security group(s): $sg_ids"
[ -n "$ecr_repos" ] && say "  ECR repositories: $ecr_repos (all images)"
[ "$have_data_bucket" = 1 ] && say "  S3 bucket $data_bucket (database dumps, release bundles; every version)"
[ -n "$config_names" ] && say "  SSM config parameters: $(wc -w <<< "$config_names" | tr -d ' ')"
if [ -n "$env_names" ]; then
  if [ "$keep_secrets" = 1 ]; then say "  SSM secrets: $(wc -w <<< "$env_names" | tr -d ' ') kept (--keep-secrets)"
  else say "  SSM secrets under $ssm_root/env/: $(wc -w <<< "$env_names" | tr -d ' ') (keys, passwords)"; fi
fi
[ "${#roles[@]}" -gt 0 ] && say "  IAM roles: ${roles[*]}"
[ "$have_profile" = 1 ] && say "  IAM instance profile ${name}-instance"
if [ "$have_smtp_user" = 1 ]; then
  if [ "$keep_secrets" = 1 ]; then say "  IAM user $smtp_user kept (--keep-secrets)"; else say "  IAM user $smtp_user and its access keys"; fi
fi
[ "$have_budget" = 1 ] && say "  Budget ${name}-monthly"
if [ "$have_stack" = 1 ] || [ "$have_state_bucket" = 1 ]; then
  if [ "$keep_bootstrap" = 1 ]; then say "  Terraform state file only (stack $stack and bucket kept, --keep-bootstrap)"
  else say "  CloudFormation stack $stack, role ${prefix}-terraform, Terraform state bucket $state_bucket"; fi
fi
nothing=1
[ -n "$instance_ids$eip_ids$sg_ids$ecr_repos$ssm_names" ] && nothing=0
[ "$have_data_bucket$have_state_bucket$have_stack$have_budget$have_profile$have_smtp_user" != "000000" ] && nothing=0
[ "${#roles[@]}" -gt 0 ] && nothing=0
if [ "$nothing" = 1 ]; then
  say "Nothing found: there is nothing to delete."
  exit 0
fi

say ""
say "This cannot be undone. The database exists only on the instance and in the data bucket."
if [ "$DRY_RUN" = "1" ]; then
  say "DRY RUN. To delete, run:"
  say "  infra/scripts/teardown.sh --apply --confirm $phrase"
  exit 0
fi
[ "$confirm" = "$phrase" ] || die "--apply needs --confirm $phrase"

# ---- helpers ----------------------------------------------------------------------------------------------------
empty_bucket() {
  local bucket="$1" payload
  while :; do
    payload=$(aws s3api list-object-versions --bucket "$bucket" --max-items 1000 --output json \
      | jq -c '{Objects: ([.Versions[]?, .DeleteMarkers[]?] | map({Key, VersionId})), Quiet: true}')
    [ "$(jq '.Objects | length' <<< "$payload")" -gt 0 ] || break
    aws s3api delete-objects --bucket "$bucket" --delete "$payload" > /dev/null
  done
}

delete_ssm() {
  local batch=() p
  for p in "$@"; do
    batch+=("$p")
    if [ "${#batch[@]}" -eq 10 ]; then aws ssm delete-parameters --names "${batch[@]}" > /dev/null; batch=(); fi
  done
  if [ "${#batch[@]}" -gt 0 ]; then aws ssm delete-parameters --names "${batch[@]}" > /dev/null; fi
}

delete_role() {
  local role="$1" p
  for p in $(aws iam list-attached-role-policies --role-name "$role" --query 'AttachedPolicies[].PolicyArn' --output text); do
    aws iam detach-role-policy --role-name "$role" --policy-arn "$p"
  done
  for p in $(aws iam list-role-policies --role-name "$role" --query 'PolicyNames' --output text); do
    aws iam delete-role-policy --role-name "$role" --policy-name "$p"
  done
  aws iam delete-role --role-name "$role"
}

# ---- 1. last backup, then a local copy --------------------------------------------------------------------------
if [ "$final_backup" = 1 ] && [ -n "$instance_ids" ] && [ "$have_data_bucket" = 1 ]; then
  for id in $instance_ids; do
    say "Taking a last database dump on $id ..."
    cmd=$(aws ssm send-command --instance-ids "$id" --document-name AWS-RunShellScript \
      --parameters 'commands=["/opt/atlas/bin/backup.sh pre-destroy"]' --query Command.CommandId --output text 2> /dev/null || true)
    if [ -n "$cmd" ]; then
      aws ssm wait command-executed --command-id "$cmd" --instance-id "$id" 2> /dev/null || warn "the final backup did not report success on $id"
    else
      warn "could not reach $id through SSM; continuing without a final backup"
    fi
  done
fi
if [ -n "$backup_dir" ] && [ "$have_data_bucket" = 1 ]; then
  mkdir -p "$backup_dir"
  say "Downloading backups to $backup_dir ..."
  aws s3 sync "s3://$data_bucket/backups/" "$backup_dir" --only-show-errors
fi

# ---- 2. compute and network -------------------------------------------------------------------------------------
for id in $instance_ids; do
  aws ec2 modify-instance-attribute --instance-id "$id" --no-disable-api-termination
  aws ec2 terminate-instances --instance-ids "$id" > /dev/null
  say "Waiting for $id to terminate ..."
  aws ec2 wait instance-terminated --instance-ids "$id"
done
for eip in $eip_ids; do aws ec2 release-address --allocation-id "$eip"; done
for sg in $sg_ids; do
  for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if aws ec2 delete-security-group --group-id "$sg" 2> /dev/null; then break; fi
    [ "$attempt" = 12 ] && die "security group $sg is still in use"
    sleep 10
  done
done

# ---- 3. images, storage, configuration --------------------------------------------------------------------------
for repo in $ecr_repos; do aws ecr delete-repository --repository-name "$repo" --force > /dev/null; done
if [ "$have_data_bucket" = 1 ]; then
  empty_bucket "$data_bucket"
  aws s3api delete-bucket --bucket "$data_bucket"
fi
if [ -n "$config_names" ]; then
  # shellcheck disable=SC2086
  delete_ssm $config_names
fi
if [ -n "$env_names" ] && [ "$keep_secrets" = 0 ]; then
  # shellcheck disable=SC2086
  delete_ssm $env_names
fi

# ---- 4. IAM and budget ------------------------------------------------------------------------------------------
if [ "$have_profile" = 1 ]; then
  for r in $(aws iam get-instance-profile --instance-profile-name "${name}-instance" --query 'InstanceProfile.Roles[].RoleName' --output text); do
    aws iam remove-role-from-instance-profile --instance-profile-name "${name}-instance" --role-name "$r"
  done
  aws iam delete-instance-profile --instance-profile-name "${name}-instance"
fi
for role in "${roles[@]}"; do delete_role "$role"; done
if [ "$have_smtp_user" = 1 ] && [ "$keep_secrets" = 0 ]; then
  for k in $(aws iam list-access-keys --user-name "$smtp_user" --query 'AccessKeyMetadata[].AccessKeyId' --output text); do
    aws iam delete-access-key --user-name "$smtp_user" --access-key-id "$k"
  done
  for p in $(aws iam list-user-policies --user-name "$smtp_user" --query 'PolicyNames' --output text); do
    aws iam delete-user-policy --user-name "$smtp_user" --policy-name "$p"
  done
  for p in $(aws iam list-attached-user-policies --user-name "$smtp_user" --query 'AttachedPolicies[].PolicyArn' --output text); do
    aws iam detach-user-policy --user-name "$smtp_user" --policy-arn "$p"
  done
  aws iam delete-user --user-name "$smtp_user"
fi
[ "$have_budget" = 1 ] && aws budgets delete-budget --account-id "$acct" --budget-name "${name}-monthly"

# ---- 5. bootstrap (last: the Terraform role and state go after everything it managed) ---------------------------
if [ "$keep_bootstrap" = 1 ]; then
  if [ "$have_state_bucket" = 1 ]; then
    for v in $(aws s3api list-object-versions --bucket "$state_bucket" --prefix "$prefix/" --query 'Versions[].VersionId' --output text); do
      aws s3api delete-object --bucket "$state_bucket" --key "$prefix/${environment}.tfstate" --version-id "$v" > /dev/null
    done
  fi
else
  if [ "$have_stack" = 1 ]; then
    aws cloudformation delete-stack --stack-name "$stack"
    aws cloudformation wait stack-delete-complete --stack-name "$stack"
  fi
  # The template retains the bucket on purpose, so it is emptied and removed here.
  if [ "$have_state_bucket" = 1 ]; then
    empty_bucket "$state_bucket"
    aws s3api delete-bucket --bucket "$state_bucket"
  fi
fi

say ""
say "Done. Atlas is gone from account $(mask_account "$acct"). Left alone: the GitHub OIDC provider, SES identities,"
say "Route 53 records and the GitHub repository variables (bootstrap.sh overwrites them). Rebuild with:"
say "  infra/scripts/bootstrap.sh --apply"
