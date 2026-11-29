export type Risk = 'clear' | 'caution' | 'danger'

export interface Assessment {
  risk: Risk
  scamType: string
  /** The single red flag that matters most, a few words. */
  tactic: string
  /** A safe line the wearer can say right now. */
  say: string
  /** One or two sentences for the trusted person. */
  summary: string
}

export const CLEAR: Assessment = { risk: 'clear', scamType: '', tactic: '', say: '', summary: '' }

export const RANK: Record<Risk, number> = { clear: 0, caution: 1, danger: 2 }

interface Rule {
  risk: Risk
  re: RegExp
  tactic: string
  say: string
}

/**
 * Instant red flags, checked on every transcript chunk before the model answers. Each one
 * is a request no real bank, police force or support desk makes, so a match alone is
 * enough to warn. The model then adds context and catches what words alone miss.
 */
const RULES: Rule[] = [
  { risk: 'danger', re: /\b(seed|recovery|secret) (phrase|words?)\b|\b12 words\b|\bprivate key\b/i, tactic: 'Asks for your seed phrase', say: 'I never share my recovery phrase.' },
  { risk: 'danger', re: /\b(verification|security|one[- ]time|sms|6[- ]digit) code\b|\bcode (we|i) (just )?sent\b|\bread (me )?the code\b/i, tactic: 'Asks for your security code', say: 'I never share codes on the phone.' },
  { risk: 'danger', re: /\bgift ?cards?\b|\bitunes cards?\b|\bgoogle play cards?\b|\bsteam cards?\b/i, tactic: 'Wants payment in gift cards', say: "I don't pay with gift cards." },
  { risk: 'danger', re: /\b(safe|secure|protected|new) (bank )?account\b/i, tactic: 'Says move money to a "safe" account', say: "I'll call my bank myself." },
  { risk: 'danger', re: /\b(bitcoin|crypto) (atm|machine|kiosk)\b|\b(send|transfer|buy) (the )?(usdt|bitcoin|btc|crypto|ton)\b/i, tactic: 'Wants you to send crypto', say: "I don't send crypto on calls." },
  { risk: 'danger', re: /\b(any ?desk|team ?viewer|quick ?support|remote access|screen ?shar\w*)\b/i, tactic: 'Wants remote access to your device', say: "I won't install anything." },
  { risk: 'caution', re: /\b(don'?t|do not) (tell|mention|talk to) (anyone|anybody|your (bank|family|wife|husband|son|daughter))\b|\bkeep (this|it) (between us|secret|confidential)\b/i, tactic: 'Tells you to keep it secret', say: "I'll talk to my family first." },
  { risk: 'caution', re: /\b(arrest|warrant|police will|lawsuit|deport\w*|frozen|suspend\w*|blocked)\b/i, tactic: 'Threatens arrest or a frozen account', say: "I'll call the official number back." },
  { risk: 'caution', re: /\b(right now|immediately|within (the )?(hour|30 minutes|\d+ minutes)|before it'?s too late|act fast)\b/i, tactic: 'Pushes you to act right now', say: "I need time. I'll call back." },
  { risk: 'caution', re: /\b(guaranteed|risk[- ]free) (returns?|profit)\b|\bdouble your (money|crypto)\b/i, tactic: 'Promises guaranteed returns', say: "No thanks, that's not real." },
]

export function quickFlags(text: string): Assessment {
  let best: Rule | undefined
  for (const r of RULES) if (r.re.test(text) && (!best || RANK[r.risk] > RANK[best.risk])) best = r
  if (!best) return CLEAR
  return { risk: best.risk, scamType: '', tactic: best.tactic, say: best.say, summary: `Red flag heard: ${best.tactic.toLowerCase()}.` }
}

/**
 * One card per risk level, so the lens stays readable: the red flag and the line to say
 * change only when the risk goes up. Claude may still add the scheme name (once) and keep
 * the summary for the trusted person current, but it never rewords a card already shown.
 */
export function merge(prev: Assessment, next: Assessment): Assessment {
  if (RANK[next.risk] > RANK[prev.risk]) return { ...next, scamType: next.scamType || prev.scamType, summary: next.summary || prev.summary }
  return { ...prev, scamType: prev.scamType || next.scamType, summary: next.summary || prev.summary }
}
