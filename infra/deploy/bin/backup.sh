#!/usr/bin/env bash
# Dumps the atlas database to s3://<bucket>/backups/ (custom format, encrypted at rest). Run nightly by
# atlas-backup.timer, before every deploy, and on demand. Usage: backup.sh [label]
set -euo pipefail
label="${1:-manual}"
# shellcheck source=/dev/null
. "${ATLAS_CONF:-/etc/atlas.conf}"
export AWS_DEFAULT_REGION="$AWS_REGION"
if [ ! -f /opt/atlas/.env ]; then
  echo "not deployed yet; nothing to back up"
  exit 0
fi
set -a
# shellcheck source=/dev/null
. /opt/atlas/.env
set +a

compose() { docker compose --env-file /opt/atlas/.env -f /opt/atlas/compose.prod.yaml "$@"; }
running=$(compose ps --status running --services 2> /dev/null || true)
if ! grep -qx db <<< "$running"; then
  echo "database container is not running; skipping backup"
  exit 0
fi

key="backups/atlas-$(date -u +%Y%m%dT%H%M%SZ)-$label.dump"
if ! compose exec -T db pg_dump -U atlas -d atlas --format=custom --compress=6 \
  | aws s3 cp - "s3://$ATLAS_BACKUP_BUCKET/$key" --sse AES256 --only-show-errors; then
  aws s3 rm "s3://$ATLAS_BACKUP_BUCKET/$key" --only-show-errors || true
  echo "backup failed" >&2
  exit 1
fi
size=$(aws s3api head-object --bucket "$ATLAS_BACKUP_BUCKET" --key "$key" --query ContentLength --output text)
if [ "$size" -lt 1024 ]; then
  echo "backup is suspiciously small ($size bytes)" >&2
  exit 1
fi
echo "backup ok: s3://$ATLAS_BACKUP_BUCKET/$key ($size bytes)"
