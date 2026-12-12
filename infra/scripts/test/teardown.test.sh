#!/usr/bin/env bash
# Tests teardown.sh against a fake `aws` that serves one Atlas stack plus unrelated resources and logs every call.
# Run: infra/scripts/test/teardown.test.sh   (needs bash, jq)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
script="$here/../teardown.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
export FAKE_LOG="$work/calls.log"
: > "$FAKE_LOG"

cat > "$work/bin/aws" << 'FAKE'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "sts get-caller-identity") echo 123456789012 ;;
  "ec2 describe-instances") echo i-0atlas ;;
  "ec2 describe-addresses") echo eipalloc-0atlas ;;
  "ec2 describe-security-groups") echo sg-0atlas ;;
  "ecr describe-repositories") printf 'atlas/web\tatlas/api\n' ;;
  "ssm get-parameters-by-path") printf '/atlas/prod/config/domain\t/atlas/prod/env/ANTHROPIC_API_KEY\n' ;;
  "s3api head-bucket")
    case "$4" in atlas-prod-123456789012 | atlas-tfstate-123456789012) exit 0 ;; *) exit 255 ;; esac ;;
  "cloudformation describe-stacks") exit 0 ;;
  "budgets describe-budget") exit 0 ;;
  "iam get-role")
    case "$4" in atlas-prod-instance | atlas-prod-github-deploy) exit 0 ;; *) exit 255 ;; esac ;;
  "iam get-instance-profile")
    [ "$4" = "--instance-profile-name" ] && [ "$5" = atlas-prod-instance ] || exit 255
    case "$*" in *query*) echo atlas-prod-instance ;; esac ;;
  "iam get-user") [ "$4" = atlas-prod-ses-smtp ] && exit 0 || exit 255 ;;
  "s3api list-object-versions") echo '{"Versions": [], "DeleteMarkers": []}' ;;
  "ec2 delete-security-group") exit 0 ;;
esac
exit 0
FAKE
chmod +x "$work/bin/aws"
export PATH="$work/bin:$PATH"

fail() { echo "FAIL: $*" >&2; echo "--- calls ---" >&2; cat "$FAKE_LOG" >&2; exit 1; }
mutating='(terminate-instances|modify-instance-attribute|release-address|delete-|detach-|remove-role|send-command|sync |put-)'

# 1. Dry run lists resources, prints the phrase and changes nothing.
out=$("$script" 2>&1) || fail "dry run exited non-zero"
grep -q "destroy-atlas-prod-9012" <<< "$out" || fail "dry run did not print the confirmation phrase"
grep -q "DRY RUN" <<< "$out" || fail "dry run did not say it is a dry run"
grep -Eq "$mutating" "$FAKE_LOG" && fail "dry run called a mutating command"
grep -q "123456789012" <<< "$out" && fail "the full account id was printed"

# 2. --apply without the phrase, or with a wrong one, is refused before any change.
: > "$FAKE_LOG"
if "$script" --apply > /dev/null 2>&1; then fail "--apply without --confirm succeeded"; fi
if "$script" --apply --confirm destroy-atlas-prod-0000 > /dev/null 2>&1; then fail "a wrong phrase was accepted"; fi
grep -Eq "$mutating" "$FAKE_LOG" && fail "a refused apply still changed something"

# 3. The right phrase deletes Atlas resources by exact name and nothing else.
: > "$FAKE_LOG"
"$script" --apply --confirm destroy-atlas-prod-9012 --no-final-backup > /dev/null 2>&1 || fail "apply with the right phrase failed"
for expected in \
  "ec2 terminate-instances --instance-ids i-0atlas" \
  "ec2 release-address --allocation-id eipalloc-0atlas" \
  "ec2 delete-security-group --group-id sg-0atlas" \
  "ecr delete-repository --repository-name atlas/web --force" \
  "s3api delete-bucket --bucket atlas-prod-123456789012" \
  "iam delete-role --role-name atlas-prod-instance" \
  "iam delete-role --role-name atlas-prod-github-deploy" \
  "iam delete-user --user-name atlas-prod-ses-smtp" \
  "budgets delete-budget --account-id 123456789012 --budget-name atlas-prod-monthly" \
  "cloudformation delete-stack --stack-name atlas-bootstrap" \
  "s3api delete-bucket --bucket atlas-tfstate-123456789012"; do
  grep -qF -- "$expected" "$FAKE_LOG" || fail "missing call: $expected"
done
grep -q "ssm delete-parameters" "$FAKE_LOG" || fail "SSM parameters were not deleted"
grep -iq "oidc" "$FAKE_LOG" && fail "the shared OIDC provider was touched"
grep -E "delete-|terminate|release" "$FAKE_LOG" | grep -vE "atlas|i-0atlas|eipalloc-0atlas|sg-0atlas|ssm delete-parameters" && fail "a call targeted something that is not Atlas"

# 4. --keep-secrets and --keep-bootstrap keep what they promise.
: > "$FAKE_LOG"
"$script" --apply --confirm destroy-atlas-prod-9012 --no-final-backup --keep-secrets --keep-bootstrap > /dev/null 2>&1 || fail "apply with keep flags failed"
grep -q "delete-user" "$FAKE_LOG" && fail "--keep-secrets deleted the SMTP user"
grep -q "ANTHROPIC_API_KEY" "$FAKE_LOG" && fail "--keep-secrets deleted the Anthropic key parameter"
grep -q "cloudformation delete-stack" "$FAKE_LOG" && fail "--keep-bootstrap deleted the stack"
echo "teardown.test.sh: ok"
