#!/usr/bin/env bash
# Deploys an image tag: render env, log in to ECR, back up the database, pull, start (migrations run first),
# wait for health, and roll back to the previous good tag if the new one does not become healthy.
# Usage: deploy.sh <image-tag>
set -euo pipefail
tag="${1:?usage: deploy.sh <image-tag>}"
cd /opt/atlas
# shellcheck source=/dev/null
. "${ATLAS_CONF:-/etc/atlas.conf}"
export AWS_DEFAULT_REGION="$AWS_REGION"

compose() { docker compose --env-file /opt/atlas/.env -f /opt/atlas/compose.prod.yaml "$@"; }

echo "==> rendering environment"
bin/render-env.sh /opt/atlas/.env
set -a
# shellcheck source=/dev/null
. /opt/atlas/.env
set +a

echo "==> signing in to ECR"
aws ecr get-login-password | docker login --username AWS --password-stdin "$ATLAS_ECR_REGISTRY" > /dev/null

previous=""
[ -f .last_good_tag ] && previous=$(cat .last_good_tag)

running=$(compose ps --status running --services 2> /dev/null || true)
if grep -qx db <<< "$running"; then
  echo "==> pre-deploy database backup"
  bin/backup.sh pre-deploy || echo "warning: pre-deploy backup failed; continuing"
fi

apply_tag() { # <tag>
  sed -i '/^IMAGE_TAG=/d' /opt/atlas/.env
  printf "IMAGE_TAG='%s'\n" "$1" >> /opt/atlas/.env
  compose pull --quiet
  compose up -d --remove-orphans
}

healthy() { # <service>
  local id
  id=$(compose ps -q "$1")
  [ -n "$id" ] && [ "$(docker inspect -f '{{.State.Health.Status}}' "$id" 2> /dev/null)" = healthy ]
}

wait_healthy() {
  for _ in $(seq 1 60); do
    if healthy api && healthy web; then return 0; fi
    sleep 5
  done
  return 1
}

echo "==> deploying $tag"
if apply_tag "$tag" && wait_healthy; then
  echo "$tag" > .last_good_tag
  docker image prune -af --filter "until=24h" > /dev/null || true
  compose ps
  echo "deployed $tag"
  exit 0
fi

echo "!! $tag did not become healthy" >&2
compose logs --tail 80 migrate api web >&2 || true
if [ -n "$previous" ] && [ "$previous" != "$tag" ]; then
  echo "==> rolling back to $previous (database migrations are not rolled back)" >&2
  apply_tag "$previous" && wait_healthy && echo "rolled back to $previous" >&2
fi
exit 1
