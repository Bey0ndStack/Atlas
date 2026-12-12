#!/usr/bin/env bash
# Tests bootstrap.sh against fake aws, gh and curl commands that log every call.
# Run: infra/scripts/test/bootstrap.test.sh   (needs bash, jq)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
script="$here/../bootstrap.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
export FAKE_LOG="$work/calls.log"
: > "$FAKE_LOG"
export ATLAS_POLL_DELAY=0

cat > "$work/bin/aws" << 'FAKE'
#!/usr/bin/env bash
printf 'aws %s\n' "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "sts get-caller-identity") echo 123456789012 ;;
  "iam list-open-id-connect-providers") echo arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com ;;
  "cloudformation describe-stacks") echo '[{"OutputKey":"TerraformRoleArn","OutputValue":"arn:aws:iam::123456789012:role/atlas-terraform"},{"OutputKey":"StateBucketName","OutputValue":"atlas-tfstate-123456789012"}]' ;;
  "iam get-role") echo arn:aws:iam::123456789012:role/atlas-prod-github-deploy ;;
  "ec2 describe-addresses") echo 3.65.141.60 ;;
  "ec2 describe-instances") echo i-0atlas ;;
  "ssm send-command") echo cmd-1 ;;
  "ssm put-parameter") cat > /dev/null ;;
esac
exit 0
FAKE
cat > "$work/bin/gh" << 'FAKE'
#!/usr/bin/env bash
printf 'gh %s\n' "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "run list") echo 4242 ;;
esac
exit 0
FAKE
cat > "$work/bin/curl" << 'FAKE'
#!/usr/bin/env bash
printf 'curl %s\n' "$*" >> "$FAKE_LOG"
echo '{"status":"ok"}'
FAKE
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH"

fail() { echo "FAIL: $*" >&2; echo "--- calls ---" >&2; cat "$FAKE_LOG" >&2; exit 1; }
secret="sk-ant-test-0123456789"

# 1. Dry run prints the plan and changes nothing, even with secrets in the environment.
out=$(ATLAS_SECRET_ANTHROPIC_API_KEY="$secret" ATLAS_SECRET_ANTHROPIC_MODEL=m "$script" 2>&1) || fail "dry run failed"
grep -q "DRY RUN" <<< "$out" || fail "dry run did not say so"
grep -Eq '^(aws cloudformation deploy|aws ssm put-parameter|gh variable set|gh workflow run)' "$FAKE_LOG" && fail "dry run changed something"
grep -q "$secret" <<< "$out" && fail "dry run printed a secret"
grep -q "123456789012" <<< "$out" && fail "the full account id was printed"

# 2. Apply: stack, variables, workflows, secrets through stdin; the secret never appears in output or arguments.
: > "$FAKE_LOG"
out=$(ATLAS_SECRET_ANTHROPIC_API_KEY="$secret" ATLAS_SECRET_ANTHROPIC_MODEL=claude-test "$script" --apply --yes --seed-knowledge 2>&1 < /dev/null) || fail "apply failed: $out"
for expected in \
  "aws cloudformation deploy --stack-name atlas-bootstrap" \
  "gh variable set AWS_TERRAFORM_ROLE_ARN" \
  "gh variable set TF_STATE_BUCKET" \
  "gh variable set AWS_DEPLOY_ROLE_ARN" \
  "gh workflow run infra.yml --repo Bey0ndStack/Atlas -f action=apply" \
  "gh workflow run deploy.yml" \
  "aws ssm put-parameter --type SecureString --overwrite --name /atlas/prod/env/ANTHROPIC_API_KEY"; do
  grep -qF -- "$expected" "$FAKE_LOG" || fail "missing call: $expected"
done
grep -q "$secret" "$FAKE_LOG" && fail "the secret appears in a command line"
grep -q "$secret" <<< "$out" && fail "the secret was printed"
grep -q "sslip.io" <<< "$out" || fail "no URL reported"
grep -q "123456789012" <<< "$out" && fail "the full account id was printed"
echo "bootstrap.test.sh: ok"
