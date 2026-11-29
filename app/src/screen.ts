import type { View } from './api'

export interface Screen {
  header: string
  body: string
  footer: string
}

// Only glyphs from the G2 font's reliable set (design guidelines): ● ○ ▲ ━ plus ASCII.
const MESSAGE_MS = 30_000

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Plain wrap to roughly the lens width so long lines break at words. */
function wrap(text: string, width = 44) {
  const out: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > width) {
      out.push(line)
      line = word
    } else line = line ? line + ' ' + word : word
  }
  if (line) out.push(line)
  return out.join('\n')
}

/** Wrap, then keep at most `lines` lines so the card never scrolls. */
function clip(text: string, lines: number) {
  const out = wrap(text).split('\n')
  if (out.length <= lines) return out.join('\n')
  return out.slice(0, lines).join('\n').replace(/\s*\S*$/, '...')
}

export function screen(v: View | null, opts: { paused: boolean; now: number }): Screen {
  if (!v) return { header: 'LIFELINE', body: 'Connecting...', footer: '' }
  const who = v.guardian.split(',')[0] || ''
  const header = opts.paused ? 'LIFELINE   ○ paused' : `LIFELINE   ● listening ${v.startedAt ? clock(opts.now - v.startedAt) : ''}`

  // A reply from the trusted person beats everything else on the lens.
  if (v.message && opts.now - v.message.at < MESSAGE_MS) {
    return {
      header,
      body: `${v.message.from.toUpperCase()} SAYS:\n\n${wrap(v.message.text.toUpperCase(), 26)}`,
      footer: 'tap: got it',
    }
  }

  const a = v.assessment
  const alerted = v.alertedAt ? `${who || 'Your person'} is alerted - reply comes here` : ''
  const tapHint = who ? `tap: alert ${who}` : 'no trusted person linked yet'

  // The card fits about 7 lines: title, rule, tactic (2), blank, say (2).
  const card = (title: string) => [title, '━━━━━━━━━━━━━━━━━━', clip(a.tactic, 2), '', clip(`SAY: "${a.say}"`, 2)].join('\n')
  if (a.risk === 'danger') {
    const type = a.scamType.length > 30 ? a.scamType.slice(0, 29) + '.' : a.scamType
    return { header, body: card(`▲ LIKELY SCAM${type ? ': ' + type : ''}`), footer: alerted || tapHint }
  }
  if (a.risk === 'caution') return { header, body: card('! CAREFUL'), footer: alerted || tapHint }
  return {
    header,
    body: ['No red flags so far.', '', v.tail ? wrap(`"...${v.tail.slice(-90)}"`) : opts.paused ? 'Hold to resume listening.' : 'Put the call on speaker.'].join('\n'),
    footer: alerted || (who ? `tap: alert ${who} · hold: pause` : 'hold: pause'),
  }
}
