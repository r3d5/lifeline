#!/bin/sh
# Speaks the scripted scam call out loud (macOS `say`) so the glasses or the simulator
# hear it through the microphone: a real end-to-end run through speech-to-text.
# Caller and wearer use different voices; after each caller line there is a pause
# (from server/src/demo.ts) so the lens can be read before the wearer answers.
# Usage: tools/scam-call.sh [caller-voice] [wearer-voice]
set -e
cd "$(dirname "$0")/../server"
CALLER="${1:-Daniel}"
WEARER="${2:-Samantha}"
npx tsx -e "import('./src/demo.ts').then(m => m.SCAM_TURNS.forEach(t => console.log([t.hold, t.caller, t.wearer].join('\t'))))" |
while IFS="$(printf '\t')" read -r hold caller wearer; do
  say -v "$CALLER" -r 165 "$caller"
  sleep "$hold"
  [ -n "$wearer" ] && say -v "$WEARER" -r 170 "$wearer"
  sleep 1.5
done
