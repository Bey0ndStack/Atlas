#!/usr/bin/env bash
# Knowledge-base operations inside the API image (ADR-0016). Needs outbound HTTPS to the documentation sources.
# Usage: kb.sh seed | ingest | status | eval
set -euo pipefail
cmd="${1:?usage: kb.sh seed|ingest|status|eval}"
compose() { docker compose --env-file /opt/atlas/.env -f /opt/atlas/compose.prod.yaml "$@"; }
cd /opt/atlas
compose run --rm --no-deps api node apps/api/dist/cli/kb.js "$cmd"
