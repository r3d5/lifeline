#!/bin/sh
# Speaks the scripted scam call out loud (macOS `say`) so the glasses or the simulator
# hear it through the microphone: a real end-to-end run through speech-to-text.
# Usage: tools/scam-call.sh [voice]   (default: Daniel; list voices with `say -v '?'`)
set -e
cd "$(dirname "$0")/../server"
VOICE="${1:-Daniel}"
npx tsx -e "import('./src/demo.ts').then(m => console.log(m.SCAM_CALL.join('\n')))" |
while IFS= read -r line; do
  say -v "$VOICE" -r 165 "$line"
  sleep 1.5
done
