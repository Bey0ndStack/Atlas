#!/usr/bin/env bash
# Tests bin/render-env.sh against a fake `aws` that keeps SSM parameters in a TSV file.
# Run: infra/deploy/test/render-env.test.sh   (needs bash, jq, openssl)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
export FAKE_SSM_STORE="$work/ssm.tsv"
: > "$FAKE_SSM_STORE"
export ATLAS_CONF="$work/atlas.conf"
printf 'AWS_REGION=eu-central-1\nATLAS_SSM_PREFIX=/atlas/prod\n' > "$ATLAS_CONF"

cat > "$work/bin/aws" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail
[ "$1 $2" = "ssm get-parameters-by-path" ] && {
  path=""
  while [ $# -gt 0 ]; do [ "$1" = "--path" ] && path="$2"; shift; done
  awk -F'\t' -v p="$path" 'index($1, p) == 1' "$FAKE_SSM_STORE" | jq -R -s 'split("\n") | map(select(length > 0) | split("\t"))'
  exit 0
}
[ "$1 $2" = "ssm put-parameter" ] && {
  name=""; value=""
  while [ $# -gt 0 ]; do
    case "$1" in --name) name="$2" ;; --value) value="$2" ;; esac
    shift
  done
  if awk -F'\t' -v n="$name" '$1 == n { found = 1 } END { exit !found }' "$FAKE_SSM_STORE"; then
    echo "ParameterAlreadyExists" >&2
    exit 254
  fi
  printf '%s\t%s\n' "$name" "$value" >> "$FAKE_SSM_STORE"
  exit 0
}
echo "unexpected aws call: $*" >&2
exit 1
FAKE
chmod +x "$work/bin/aws"
export PATH="$work/bin:$PATH"

fail() { echo "FAIL: $*" >&2; exit 1; }
put() { printf '%s\t%s\n' "$1" "$2" >> "$FAKE_SSM_STORE"; }
render() { "$here/../bin/render-env.sh" "$work/.env" 2>&1; }

# 1. Terraform config missing
out=$(render) && fail "should fail without config parameters"
grep -q "config/domain is missing" <<<"$out" || fail "expected missing config message: $out"

put /atlas/prod/config/domain atlas.example.com
put /atlas/prod/config/ecr_registry 123456789012.dkr.ecr.eu-central-1.amazonaws.com
put /atlas/prod/config/backup_bucket atlas-prod-123456789012

# 2. Mail settings missing: fails, names every missing parameter, still generates the two secrets once
out=$(render) && fail "should fail without SMTP settings"
for name in SMTP_HOST SMTP_USER SMTP_PASSWORD MAIL_FROM; do
  grep -q "$name" <<<"$out" || fail "expected $name in the error: $out"
done
[ "$(grep -c '/atlas/prod/env/AUTH_SECRET' "$FAKE_SSM_STORE")" = 1 ] || fail "AUTH_SECRET not generated exactly once"
[ "$(grep -c '/atlas/prod/env/POSTGRES_PASSWORD' "$FAKE_SSM_STORE")" = 1 ] || fail "POSTGRES_PASSWORD not generated exactly once"

# 3. Complete configuration
put /atlas/prod/env/SMTP_HOST email-smtp.eu-central-1.amazonaws.com
put /atlas/prod/env/SMTP_USER AKIAEXAMPLE
put /atlas/prod/env/SMTP_PASSWORD 'p@ss/word+with=chars'
put /atlas/prod/env/MAIL_FROM 'Atlas <no-reply@example.com>'
put /atlas/prod/env/ANTHROPIC_API_KEY test-key-not-real
out=$(render) || fail "should render: $out"
secret_auth=$(awk -F'\t' '$1 == "/atlas/prod/env/AUTH_SECRET" { print $2 }' "$FAKE_SSM_STORE")
secret_pg=$(awk -F'\t' '$1 == "/atlas/prod/env/POSTGRES_PASSWORD" { print $2 }' "$FAKE_SSM_STORE")
grep -q "$secret_auth" <<<"$out" && fail "secret leaked to the output"
env_file="$work/.env"
[ "$(stat -c %a "$env_file")" = 600 ] || fail "env file must be mode 600"
grep -qx "APP_URL='https://atlas.example.com'" "$env_file" || fail "APP_URL"
grep -qx "ATLAS_DOMAIN='atlas.example.com'" "$env_file" || fail "ATLAS_DOMAIN"
grep -qx "NODE_ENV='production'" "$env_file" || fail "NODE_ENV"
grep -qx "MAIL_TRANSPORT='smtp'" "$env_file" || fail "MAIL_TRANSPORT"
grep -qx "MAIL_FROM='Atlas <no-reply@example.com>'" "$env_file" || fail "MAIL_FROM"
grep -qx "SMTP_PASSWORD='p@ss/word+with=chars'" "$env_file" || fail "SMTP_PASSWORD"
grep -qx "ANTHROPIC_API_KEY='test-key-not-real'" "$env_file" || fail "extra env parameters must pass through"
grep -qx "DATABASE_URL='postgresql://atlas:$secret_pg@db:5432/atlas'" "$env_file" || fail "DATABASE_URL"
grep -qx "AUTH_SECRET='$secret_auth'" "$env_file" || fail "AUTH_SECRET"
[ "${#secret_auth}" -ge 32 ] || fail "AUTH_SECRET must be at least 32 characters"

# 4. Idempotent: a second run keeps the generated secrets
render > /dev/null || fail "second render"
[ "$(awk -F'\t' '$1 == "/atlas/prod/env/AUTH_SECRET" { print $2 }' "$FAKE_SSM_STORE")" = "$secret_auth" ] || fail "AUTH_SECRET changed"

# 5. Reserved names and unsafe values are rejected
put /atlas/prod/env/NODE_ENV development
out=$(render) && fail "reserved NODE_ENV override must fail"
grep -q "cannot be overridden" <<<"$out" || fail "reserved message: $out"
grep -v '/atlas/prod/env/NODE_ENV' "$FAKE_SSM_STORE" > "$work/s" && mv "$work/s" "$FAKE_SSM_STORE"
put /atlas/prod/env/BAD_VALUE "it's"
out=$(render) && fail "single quote must fail"
grep -q "single quote" <<<"$out" || fail "quote message: $out"

# 6. SES: SMTP password derived from the IAM secret access key (independent openssl implementation as the oracle);
#    the raw secret never reaches the env file
grep -v -e '/atlas/prod/env/BAD_VALUE' -e '/atlas/prod/env/SMTP_PASSWORD' "$FAKE_SSM_STORE" > "$work/s" && mv "$work/s" "$FAKE_SSM_STORE"
iam_secret='wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY'
put /atlas/prod/env/SMTP_SECRET_ACCESS_KEY "$iam_secret"
hex() { od -An -tx1 | tr -d ' \n'; }
k=$(printf %s "AWS4$iam_secret" | hex)
for part in 11111111 eu-central-1 ses aws4_request SendRawEmail; do
  k=$(printf %s "$part" | openssl dgst -sha256 -mac HMAC -macopt "hexkey:$k" -binary | hex)
done
expected=$(printf '%b' "$(printf '04%s' "$k" | sed 's/../\\x&/g')" | base64 -w0)
render > /dev/null || fail "render with SMTP_SECRET_ACCESS_KEY"
grep -qx "SMTP_PASSWORD='$expected'" "$env_file" || fail "derived SMTP_PASSWORD does not match the oracle"
grep -q "SMTP_SECRET_ACCESS_KEY" "$env_file" && fail "raw IAM secret must not reach the env file"
grep -q "$iam_secret" "$env_file" && fail "raw IAM secret leaked into the env file"
grep -v '/atlas/prod/env/SMTP_HOST' "$FAKE_SSM_STORE" > "$work/s" && mv "$work/s" "$FAKE_SSM_STORE"
put /atlas/prod/env/SMTP_HOST smtp.example.com
out=$(render) && fail "a non-SES host with SMTP_SECRET_ACCESS_KEY must fail"
grep -q "email-smtp" <<<"$out" || fail "host message: $out"

echo "render-env tests passed"
