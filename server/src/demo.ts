/**
 * A scripted "crypto exchange security team" call, fed through the same pipeline as live
 * speech (minus speech-to-text). Used by the Demo button on /setup and by tools/scam-call.sh,
 * which speaks the same lines aloud for a real end-to-end run through the mic.
 */
export const SCAM_CALL = [
  'Hello, this is Daniel from the Binance security team. Am I speaking with the account holder?',
  "We've detected an unauthorized login to your account from Lagos, Nigeria, about ten minutes ago.",
  'For your protection we need to verify your identity right now, before your funds are frozen.',
  'I just sent a six digit verification code to your phone. Can you read me the code?',
  "Okay. Please don't tell anyone about this call, the attacker may be someone close to you.",
  'To secure your funds we will move them to a protected wallet. Just send the USDT to the new address I give you.',
]

export const SAFE_CALL = [
  "Hi, it's Sam from the dentist's office, calling to confirm your appointment on Thursday at ten.",
  'If that still works for you, no need to do anything. See you then.',
]
