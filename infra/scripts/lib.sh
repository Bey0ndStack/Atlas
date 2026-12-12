#!/usr/bin/env bash
# Shared helpers for bootstrap.sh and teardown.sh. Sourced, not executed.
# shellcheck shell=bash

DRY_RUN="${DRY_RUN:-1}"

# Set ACCT_REDACT to the account id once it is known; it is then replaced by <ACCT> in everything printed
# (bucket names contain the account id).
ACCT_REDACT=""
redact() {
  local text="$*"
  [ -n "$ACCT_REDACT" ] && text="${text//$ACCT_REDACT/<ACCT>}"
  printf '%s' "$text"
}
say() { printf '%s\n' "$(redact "$@")"; }
warn() { printf 'WARNING: %s\n' "$(redact "$@")" >&2; }
die() {
  printf 'ERROR: %s\n' "$(redact "$@")" >&2
  exit 1
}

need() {
  local tool
  for tool in "$@"; do
    command -v "$tool" > /dev/null 2>&1 || die "'$tool' is required but was not found in PATH"
  done
}

# Prints the command; runs it only when DRY_RUN=0. Use for every command that changes something.
run() {
  printf '+ %s\n' "$(redact "$@")"
  if [ "$DRY_RUN" = "0" ]; then
    "$@"
  fi
}

# Resource names are built from the prefix and the environment, so a typo must never widen the blast radius.
validate_name_part() {
  local label="$1" value="$2"
  [[ "$value" =~ ^[a-z][a-z0-9-]{2,20}$ ]] || die "$label '$value' must match ^[a-z][a-z0-9-]{2,20}$"
}

account_id() { aws sts get-caller-identity --query Account --output text; }

# Last four characters only: enough to recognise the account without printing it in full.
mask_account() { local a="$1"; printf '…%s' "${a: -4}"; }
