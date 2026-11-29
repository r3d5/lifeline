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
function wrap(text: string, width = 34) {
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

  if (a.risk === 'danger') {
    return {
      header,
      body: [`▲ LIKELY SCAM${a.scamType ? ': ' + a.scamType : ''}`, '━━━━━━━━━━━━━━━━━━', wrap(a.tactic), '', 'SAY:', wrap(`"${a.say}"`)].join('\n'),
      footer: alerted || tapHint,
    }
  }
  if (a.risk === 'caution') {
    return {
      header,
      body: ['! CAREFUL', '━━━━━━━━━━━━━━━━━━', wrap(a.tactic), '', 'SAY:', wrap(`"${a.say}"`)].join('\n'),
      footer: alerted || tapHint,
    }
  }
  return {
    header,
    body: ['No red flags so far.', '', v.tail ? wrap(`"...${v.tail.slice(-90)}"`) : opts.paused ? 'Hold to resume listening.' : 'Put the call on speaker.'].join('\n'),
    footer: alerted || (who ? `tap: alert ${who} · hold: pause` : 'hold: pause'),
  }
}
