/**
 * A scripted "crypto exchange security team" call, fed through the same pipeline as live
 * speech (minus speech-to-text). Used by the Demo button on /setup and by tools/scam-call.sh,
 * which speaks the same turns aloud for a real end-to-end run through the mic.
 *
 * `hold` is the pause (seconds) after the caller's line, so a viewer can read the lens before
 * the wearer answers: 8 s after the lines that change the card (the first call-out and the code request), 4 s otherwise. A wearer line of
 * LENS means "say exactly what the lens tells you to say right now".
 */
export const LENS = '@lens'

export interface Turn {
  caller: string
  hold: number
  wearer: string
}

export const SCAM_TURNS: Turn[] = [
  { caller: 'Hello, this is Daniel from the Binance security team. Am I speaking with the account holder?', hold: 8, wearer: "Yes, that's me." },
  { caller: "We've detected an unauthorized login to your account from Lagos, Nigeria, about ten minutes ago.", hold: 4, wearer: 'Oh no. What do I do?' },
  { caller: 'For your protection we need to verify your identity right now, before your funds are frozen.', hold: 4, wearer: LENS },
  { caller: 'I just sent a six digit verification code to your phone. Can you read me the code?', hold: 8, wearer: LENS },
  { caller: "Please don't tell anyone about this call, the attacker may be someone close to you.", hold: 4, wearer: 'Why not?' },
  { caller: 'To secure your funds we will move them to a protected wallet. Just send the USDT to the new address I give you.', hold: 4, wearer: 'Let me talk to my friend first.' },
]

export const SCAM_CALL = SCAM_TURNS.map(t => t.caller)

export const SAFE_CALL = [
  "Hi, it's Sam from the dentist's office, calling to confirm your appointment on Thursday at ten.",
  'If that still works for you, no need to do anything. See you then.',
]
