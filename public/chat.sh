#!/usr/bin/env bash
#
# Frontier for All: a one-file chat client.
#
# A testing tool. Nothing to install and nothing to uninstall.
#
#   curl -fsSL https://frontier-for-all.vercel.app/chat.sh | bash
#
# One-shot instead of a conversation:
#
#   curl -fsSL https://frontier-for-all.vercel.app/chat.sh | bash -s -- "say hello"
#
# It signs in with the device flow, so it never sees an AI provider key. It gets
# a Frontier token scoped to this script alone, which you can revoke on its own
# from your dashboard. The model is whatever you chose there. This script does
# not get a say, and does not ask for one.
#
# Needs: bash, curl, python3.

set -uo pipefail

HOST="${FRONTIER_HOST:-https://frontier-for-all.vercel.app}"
CLIENT_ID="${FRONTIER_CLIENT_ID:-d3f0a1c2-1111-4a00-8b00-000000000002}"
STORE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/frontier"
STORE="$STORE_DIR/chat-token.json"

if [ -t 1 ]; then
  BOLD=$'\033[1m'; DIM=$'\033[2m'; OFF=$'\033[0m'
else
  BOLD=""; DIM=""; OFF=""
fi

say() { printf '%s\n' "$*"; }
die() { printf '\n  %s\n\n' "$*" >&2; exit 1; }

for tool in curl python3; do
  command -v "$tool" >/dev/null 2>&1 || die "This script needs $tool."
done

# Piping into bash means stdin is the script, not the keyboard, so every prompt
# is read from the terminal directly.
if [ -r /dev/tty ]; then
  INPUT=/dev/tty
elif [ -t 0 ]; then
  INPUT=/dev/stdin
else
  INPUT=""
fi

# ---------------------------------------------------------------- json helpers

# Pull one top-level string or number out of a JSON object on stdin.
jget() {
  python3 -c '
import json, sys
try:
    value = json.load(sys.stdin)
except Exception:
    sys.exit(0)
for key in sys.argv[1:]:
    if not isinstance(value, dict):
        sys.exit(0)
    value = value.get(key)
    if value is None:
        sys.exit(0)
print(value)
' "$@"
}

json_string() {
  python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))'
}

# ------------------------------------------------------------------- the token

load_token() {
  [ -f "$STORE" ] || return 1
  ACCESS_TOKEN=$(jget access_token < "$STORE")
  REFRESH_TOKEN=$(jget refresh_token < "$STORE")
  SAVED_HOST=$(jget host < "$STORE")
  [ -n "${ACCESS_TOKEN:-}" ] || return 1
  [ "${SAVED_HOST:-}" = "$HOST" ] || return 1
  return 0
}

save_token() {
  mkdir -p "$STORE_DIR"
  chmod 700 "$STORE_DIR" 2>/dev/null
  umask 077
  printf '%s' "$1" | HOST="$HOST" python3 -c '
import json, sys, os
tokens = json.load(sys.stdin)
tokens["host"] = os.environ["HOST"]
json.dump(tokens, sys.stdout)
' > "$STORE"
  chmod 600 "$STORE" 2>/dev/null
  ACCESS_TOKEN=$(jget access_token < "$STORE")
  REFRESH_TOKEN=$(jget refresh_token < "$STORE")
}

refresh_token_now() {
  [ -n "${REFRESH_TOKEN:-}" ] || return 1
  local response
  response=$(curl -fsS -X POST "$HOST/token" \
    -d "grant_type=refresh_token" \
    --data-urlencode "refresh_token=$REFRESH_TOKEN" \
    -d "client_id=$CLIENT_ID" 2>/dev/null) || return 1
  [ -n "$(printf '%s' "$response" | jget access_token)" ] || return 1
  save_token "$response"
  return 0
}

sign_in() {
  local response device_code user_code verify interval expires

  response=$(curl -fsS -X POST "$HOST/device/code" -d "client_id=$CLIENT_ID") \
    || die "Could not reach $HOST."

  device_code=$(printf '%s' "$response" | jget device_code)
  user_code=$(printf '%s' "$response" | jget user_code)
  verify=$(printf '%s' "$response" | jget verification_uri)
  interval=$(printf '%s' "$response" | jget interval)
  expires=$(printf '%s' "$response" | jget expires_in)

  [ -n "$device_code" ] || die "$(printf '%s' "$response" | jget error_description)"

  interval=${interval:-5}
  expires=${expires:-600}

  say ""
  say "  Open this page and enter the code."
  say ""
  say "  ${BOLD}${verify}${OFF}"
  say "  ${BOLD}${user_code}${OFF}"
  say ""
  printf '  %sWaiting. The code is good for %s minutes.%s' "$DIM" "$((expires / 60))" "$OFF"

  local waited=0 poll error
  while [ "$waited" -lt "$expires" ]; do
    sleep "$interval"
    waited=$((waited + interval))
    printf '.'

    poll=$(curl -fsS -X POST "$HOST/device/token" \
      -d "grant_type=urn:ietf:params:oauth:grant-type:device_code" \
      -d "device_code=$device_code" \
      -d "client_id=$CLIENT_ID" 2>/dev/null)

    if [ -n "$(printf '%s' "$poll" | jget access_token)" ]; then
      save_token "$poll"
      say ""
      say ""
      say "  Signed in. Token saved to $STORE (readable only by you)."
      say "  ${DIM}Revoke this script any time from $HOST/dashboard.${OFF}"
      return 0
    fi

    error=$(printf '%s' "$poll" | jget error)
    case "$error" in
      authorization_pending) ;;
      slow_down) interval=$((interval + 5)) ;;
      access_denied) say ""; die "Declined. Nothing was granted." ;;
      expired_token) say ""; die "That code expired. Run it again for a fresh one." ;;
      "") ;;
      *) say ""; die "$(printf '%s' "$poll" | jget error_description)" ;;
    esac
  done

  say ""
  die "Gave up waiting."
}

# ---------------------------------------------------------------------- asking

# Streams the reply and prints it as it arrives. The messages array is built in
# python so that quotes, newlines and anything else in the prompt survive.
ask() {
  local prompt="$1" body headers replyfile status

  body=$(HISTORY="$HISTORY_JSON" PROMPT="$prompt" python3 -c '
import json, os
history = json.loads(os.environ["HISTORY"])
history.append({"role": "user", "content": os.environ["PROMPT"]})
print(json.dumps({"messages": history, "stream": True}))
')

  headers=$(mktemp)
  replyfile=$(mktemp)

  # No command substitution here on purpose: the deltas have to reach the
  # terminal as they arrive, not after the whole answer is buffered. The reader
  # writes the assembled text to a file so the next turn keeps the context, and
  # prints a plain error if the body turned out not to be a stream.
  curl -sS -N -D "$headers" -X POST "$HOST/api/v1/chat/completions" \
    -H "Authorization: Bearer $ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -d "$body" \
    | REPLY_FILE="$replyfile" python3 -u -c '
import json, os, sys

deltas, other = [], []

for line in sys.stdin:
    if line.startswith("data:"):
        payload = line[5:].strip()
        if not payload or payload == "[DONE]":
            continue
        try:
            piece = json.loads(payload)["choices"][0]["delta"].get("content")
        except Exception:
            continue
        if piece:
            deltas.append(piece)
            sys.stdout.write(piece)
            sys.stdout.flush()
    else:
        other.append(line)

with open(os.environ["REPLY_FILE"], "w") as handle:
    handle.write("".join(deltas))

if not deltas and other:
    raw = "".join(other).strip()
    try:
        message = json.loads(raw)["error"]["message"]
    except Exception:
        message = raw[:400]
    if message:
        sys.stdout.write("\n  " + message + "\n")
'

  status=$(awk 'tolower($1) ~ /^http/ {print $2}' "$headers" | tail -1)
  MODEL=$(awk -F': ' 'tolower($1) == "x-frontier-model" {print $2}' "$headers" | tr -d '\r')
  PROVIDER=$(awk -F': ' 'tolower($1) == "x-frontier-provider" {print $2}' "$headers" | tr -d '\r')

  if [ "${status:-000}" != "200" ]; then
    rm -f "$headers" "$replyfile"
    MODEL=""; PROVIDER=""
    return 1
  fi

  HISTORY_JSON=$(HISTORY="$HISTORY_JSON" PROMPT="$prompt" REPLY_FILE="$replyfile" python3 -c '
import json, os
history = json.loads(os.environ["HISTORY"])
history.append({"role": "user", "content": os.environ["PROMPT"]})
try:
    with open(os.environ["REPLY_FILE"]) as handle:
        reply = handle.read()
except Exception:
    reply = ""
history.append({"role": "assistant", "content": reply})
print(json.dumps(history[-20:]))
')

  rm -f "$headers" "$replyfile"
  return 0
}

# ------------------------------------------------------------------------ main

case "${1:-}" in
  --forget)
    rm -f "$STORE"
    say ""
    say "  Token removed from this machine."
    say "  ${DIM}To withdraw access properly, revoke it on $HOST/dashboard.${OFF}"
    say ""
    exit 0
    ;;
  --help|-h)
    say ""
    say "  ${BOLD}Frontier chat${OFF}, a one-file testing client."
    say ""
    say "    bash chat.sh                 start a conversation"
    say "    bash chat.sh \"one question\"  ask once and exit"
    say "    bash chat.sh --forget        delete the saved token"
    say ""
    say "    FRONTIER_HOST                default $HOST"
    say "    FRONTIER_CLIENT_ID           if you registered your own client"
    say ""
    say "  The model comes from your Frontier dashboard. This script cannot"
    say "  choose it, and does not try."
    say ""
    exit 0
    ;;
esac

if ! load_token; then
  sign_in
elif ! curl -fsS -o /dev/null "$HOST/api/v1/models" -H "Authorization: Bearer $ACCESS_TOKEN" 2>/dev/null; then
  refresh_token_now || sign_in
fi

CHOSEN=$(curl -fsS "$HOST/api/v1/models" -H "Authorization: Bearer $ACCESS_TOKEN" 2>/dev/null \
  | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)["data"]
except Exception:
    data = []
print(data[0]["id"] if data else "")
')

HISTORY_JSON="[]"

if [ -n "${1:-}" ]; then
  say ""
  if ask "$*"; then
    say ""
    say ""
    say "  ${DIM}${MODEL} on ${PROVIDER}, your choice, not this script's.${OFF}"
  fi
  say ""
  exit 0
fi

[ -n "$INPUT" ] || die "No terminal to read from. Pass a question as an argument instead."

say ""
if [ -n "$CHOSEN" ]; then
  say "  ${DIM}Talking to ${BOLD}${CHOSEN}${OFF}${DIM}, the model you chose on your dashboard.${OFF}"
else
  say "  ${DIM}No model available. Connect a provider key at $HOST/dashboard.${OFF}"
fi
say "  ${DIM}Blank line or Ctrl-C to stop.${OFF}"
say ""

while true; do
  printf '%s> %s' "$BOLD" "$OFF"
  IFS= read -r line < "$INPUT" || break
  [ -n "$line" ] || break

  say ""
  if ask "$line"; then
    say ""
    say "  ${DIM}${MODEL} on ${PROVIDER}${OFF}"
  fi
  say ""
done

say ""
say "  ${DIM}Bye. The token stays in $STORE until you run --forget.${OFF}"
say ""
