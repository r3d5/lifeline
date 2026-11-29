#!/bin/sh
# Speaks the scripted scam call out loud (macOS `say`) so the glasses or the simulator
# hear it through the microphone: a real end-to-end run through speech-to-text.
# Caller and wearer use different voices. After each caller line there is a pause (from
# server/src/demo.ts) so the lens can be read; on "@lens" turns the wearer says exactly
# the line the lens is showing, fetched live from the server.
# Usage: tools/scam-call.sh [caller-voice] [wearer-voice]
#   needs LIFELINE_TOKEN (a paired device token) or app/.env.local with VITE_DEV_TOKEN
# At the end it taps the glasses once (alerting the trusted person) through the simulator's
# automation port, if one is running (SIM_AUTOMATION, default http://127.0.0.1:9898).
# Set NO_TAP=1 to tap yourself.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER="${LIFELINE_SERVER:-http://localhost:8788}"
TOKEN="${LIFELINE_TOKEN:-$(sed -n 's/^VITE_DEV_TOKEN=//p' "$ROOT/app/.env.local" 2>/dev/null)}"
SIM="${SIM_AUTOMATION:-http://127.0.0.1:9898}"
CALLER="${1:-Daniel}"
WEARER="${2:-Samantha}"

lens_line() {
  curl -s -H "Authorization: Bearer $TOKEN" "$SERVER/api/view" |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["assessment"]["say"])'
}

cd "$ROOT/server"
npx tsx -e "import('./src/demo.ts').then(m => m.SCAM_TURNS.forEach(t => console.log([t.hold, t.caller, t.wearer].join('\t'))))" |
while IFS="$(printf '\t')" read -r hold caller wearer; do
  echo "CALLER: $caller"
  say -v "$CALLER" -r 165 "$caller"
  sleep "$hold"
  [ "$wearer" = "@lens" ] && wearer="$(lens_line)"
  if [ -n "$wearer" ]; then
    echo "WEARER: $wearer"
    say -v "$WEARER" -r 170 "$wearer"
  fi
  sleep 1.5
done

if [ -z "$NO_TAP" ] && curl -s --max-time 2 "$SIM/api/ping" | grep -q pong; then
  echo "TAP: alerting the trusted person"
  curl -s -X POST "$SIM/api/input" -H 'Content-Type: application/json' -d '{"action":"click"}' >/dev/null
fi
