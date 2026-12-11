#!/usr/bin/env bash
# DESTRUCTIVE: replaces the atlas database with a dump from S3.
# Usage: restore.sh <s3-key | latest> --yes      (keys look like backups/atlas-20261212T011500Z-scheduled.dump)
set -euo pipefail
target="${1:?usage: restore.sh <s3-key|latest> --yes}"
[ "${2:-}" = "--yes" ] || {
  echo "refusing to restore without --yes" >&2
  exit 2
}
# shellcheck source=/dev/null
. "${ATLAS_CONF:-/etc/atlas.conf}"
export AWS_DEFAULT_REGION="$AWS_REGION"
set -a
# shellcheck source=/dev/null
. /opt/atlas/.env
set +a
compose() { docker compose --env-file /opt/atlas/.env -f /opt/atlas/compose.prod.yaml "$@"; }

if [ "$target" = latest ]; then
  target=$(aws s3api list-objects-v2 --bucket "$ATLAS_BACKUP_BUCKET" --prefix backups/ \
    --query 'sort_by(Contents, &LastModified)[-1].Key' --output text)
fi
[ -n "$target" ] && [ "$target" != None ] || {
  echo "no backup found" >&2
  exit 1
}

file=$(mktemp /var/tmp/atlas-restore.XXXXXX)
trap 'rm -f "$file"' EXIT
echo "==> downloading $target"
aws s3 cp "s3://$ATLAS_BACKUP_BUCKET/$target" "$file" --only-show-errors

echo "==> safety backup of the current database"
/opt/atlas/bin/backup.sh pre-restore || echo "warning: safety backup failed"

echo "==> stopping app containers"
compose stop web api
echo "==> recreating the database"
compose exec -T db psql -U atlas -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS atlas WITH (FORCE)" -c "CREATE DATABASE atlas OWNER atlas"
echo "==> restoring"
compose exec -T db pg_restore -U atlas -d atlas --no-owner --exit-on-error < "$file"
echo "==> starting app containers"
compose up -d
echo "restored $target"
