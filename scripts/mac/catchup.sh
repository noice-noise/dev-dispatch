#!/bin/bash
# Starts today's Dev Dispatch run from this Mac once it is past 06:47 and no run
# has succeeded yet today. launchd calls it at 06:47, at login and every 30
# minutes, so a Mac that was off or asleep at 06:47 catches up when it comes
# back. Safe to call any number of times: the workflow itself also skips a day
# that is already posted.
set -euo pipefail

REPO="${DEV_DISPATCH_REPO:-noice-noise/dev-dispatch}"
SEND_AT="${DEV_DISPATCH_TIME:-0647}" # local time, HHMM
MAX_FAILED=3                         # failed runs today before giving up
STATE_DIR="$HOME/Library/Caches/dev-dispatch"
DONE_FILE="$STATE_DIR/done"

log() { echo "$(date '+%F %T') $*"; }

today=$(date +%F)
if (( 10#$(date +%H%M) < 10#$SEND_AT )); then exit 0; fi
if [ "$(cat "$DONE_FILE" 2>/dev/null)" = "$today" ]; then exit 0; fi

# Count today's runs (local midnight onward): succeeded, still going, failed.
midnight=$(date -j -f '%F %T' "$today 00:00:00" +%s)
filter='[.[] | select((.createdAt | fromdateiso8601) >= MIDNIGHT)]
  | "\(map(select(.conclusion == "success")) | length) \(map(select(.status != "completed")) | length) \(map(select(.status == "completed" and .conclusion != "success")) | length)"'
counts=$(gh run list -R "$REPO" -w dispatch.yml -L 30 \
  --json createdAt,status,conclusion --jq "${filter/MIDNIGHT/$midnight}")
read -r ok active failed <<<"$counts"

if (( ok > 0 )); then
  mkdir -p "$STATE_DIR"
  echo "$today" >"$DONE_FILE"
  log "today's digest is out"
elif (( active > 0 )); then
  log "a run is in progress; checking again later"
elif (( failed >= MAX_FAILED )); then
  log "$failed runs failed today; not retrying until tomorrow"
else
  gh workflow run dispatch.yml -R "$REPO"
  log "started today's run ($failed failed before)"
fi
