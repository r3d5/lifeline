# Lifeline

**A scam alarm for live calls on Even G2, with someone you trust one tap away on Telegram.**

Track: **Messaging & News** (Telegram), also entered for **Best Telegram integration**. Uses Claude (AI Assistants & Work) for the risk analysis.

**Demo video (2 min):** https://youtu.be/5La88k8_sQo

![Lifeline on the G2 lens](docs/danger.png)

## The problem

Phone and face-to-face scams take billions a year, mostly from older people: the fake bank "fraud team", the crypto exchange "security desk", the grandchild in trouble. They all run the same script: urgency, secrecy, then a request no real institution makes, such as reading out a code, buying gift cards or moving money to a "safe" account.

In the moment, the victim is on the call and can't look anything up or ask anyone. The scammer makes sure of it ("don't hang up", "don't tell your bank").

## What Lifeline does

1. **Listens to the call you are on.** Put it on speaker, or wear the glasses in a face-to-face conversation. Audio goes to your own Lifeline server in 4-second chunks, where Groq Whisper transcribes it.
2. **Shows one warning when a red flag appears:** what is happening and a safe sentence to say.
   ```
   ▲ LIKELY SCAM: Crypto support scam
   ━━━━━━━━━━━━━━━━━━
   Asks for your security code

   SAY:
   "I don't read codes out. Goodbye."
   ```
   Instant rules catch the hard red flags in under a second: codes, seed phrases, gift cards, "safe account", crypto ATMs, remote-access apps. Claude Haiku then reads the whole conversation, names the scheme, and catches what keywords miss. The risk level only goes up during a call, so a calm sentence never hides a red flag.
3. **One tap brings in your trusted person.** Your son, daughter or a friend gets a Telegram message: the scheme, the red flag, a summary and the last lines of the call.
4. **They answer onto your lens.** One-tap replies (🛑 *Hang up now*, 📞 *Call back later*, ✋ *Don't pay, I'm calling*, 👍 *Sounds OK*) or any text they type appear on the glasses within about 2 seconds: `ANNA SAYS: HANG UP NOW`. Each new red flag after the alert is forwarded to them automatically.

The caller never sees a phone screen, so they never know you're getting help.

Optional: **auto-alert** sends the Telegram message as soon as a call is rated "likely scam", with no tap needed. It's meant for a parent who might not think to tap.

## Controls on the glasses

| Input | Action |
|---|---|
| Open the app | Starts listening |
| Tap | Alert your trusted person (or dismiss their message) |
| Hold | Pause / resume listening |
| Double-tap | Exit |

## Why glasses

You can't look at a phone screen while it's at your ear on a call, and a scammer in front of you would see you checking one. The G2 lens is private, glanceable and hands-free, and the mic is already there. Lifeline shows one thing at a time: the risk, the red flag, the line to say, or your person's reply.

## Architecture

```
G2 mic ──PCM 4s──▶ Lifeline server ──▶ Groq Whisper (speech-to-text)
                      │                 instant red-flag rules
                      │                 Claude Haiku (scheme, tactic, safe line, summary)
G2 lens ◀──view──── session ◀──────────▶ Telegram Bot API ◀──▶ trusted person
```

- `server/`: TypeScript (Hono). `flags.ts` has the instant rules, `analyze.ts` the Claude structured output, `session.ts` the escalate-only risk state and alert logic, `bot.ts` Telegram via long polling (no public URL needed), `stt.ts` Whisper with a silence gate. `setup.html` is the setup page: trusted-person invite link, glasses pairing code, auto-alert switch, scripted demo calls.
- `app/`: the G2 web app (Even Hub SDK 0.0.16). Header, card and footer text containers. Mic streaming via `audioControl`; the phone screen mirrors the lens.
- API keys stay on the server. The glasses app holds only a device token from a 6-digit pairing code.

## Run it

Requires Node 20+, the Even Hub simulator (`npm i -g @evenrealities/evenhub-simulator`) or a G2.

```bash
# 1. server
cd server
cp .env.example .env    # add ANTHROPIC_API_KEY, GROQ_API_KEY, TELEGRAM_BOT_TOKEN (@BotFather), ADMIN_PASSWORD
npm install
npm run dev             # http://localhost:8788/setup

# 2. glasses app
cd ../app
npm install
npm run dev             # http://localhost:5174
npm run simulate        # or: npx evenhub qr --url http://<your-ip>:5174
```

On the setup page at `/setup`:
1. Send the invite link to your trusted person. They open it in Telegram and press **Start**.
2. Click **Show pairing code** and enter it in the Lifeline app on your phone.
3. Try it: **Play scam call** feeds a scripted call through the pipeline (no microphone needed), or run `tools/scam-call.sh`, which speaks the call aloud so the glasses or simulator hear it through the mic.

Tests: `cd server && npm test` (rules, escalation, alerts, auto-alert, Telegram linking and replies).

## Safety and privacy

- **No money moves, ever.** Lifeline only warns and connects you to a person you chose.
- Audio is sent only to your own server for transcription and is never stored; the transcript lives in memory for the current call.
- Only people who opened your private invite link can receive alerts or write to your lens. Messages from anyone else are ignored. **Remove all + new link** revokes everyone.
- It says "likely scam", never "this is definitely a scam", and the decision stays with you.

## Built during the hackathon

Everything in this repo was written on Nov 29, 2026, during the Heads Up hackathon (Nov 23 to 29). The pairing flow, setup-page layout and Even Hub SDK wiring were adapted from my earlier hackathon project, Signal Order (also built during the event).
