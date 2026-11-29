import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { Hono, type Context, type Next } from 'hono'
import { getSignedCookie, setSignedCookie } from 'hono/cookie'
import { cors } from 'hono/cors'
import { analyze } from './analyze.ts'
import { Bot } from './bot.ts'
import { LENS, SAFE_CALL, SCAM_TURNS } from './demo.ts'
import { Session } from './session.ts'
import { level, transcribe } from './stt.ts'
import { save, state } from './store.ts'

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? ''
if (ADMIN_PASSWORD.length < 8) throw new Error('Set ADMIN_PASSWORD (8+ chars) in server/.env')
const COOKIE_SECRET = createHash('sha256').update('lifeline:' + ADMIN_PASSWORD).digest('hex')

const bot = new Bot()
const session = new Session({
  analyze: t => (process.env.ANTHROPIC_API_KEY ? analyze(t) : Promise.resolve(null)),
  notify: (a, t, kind) => bot.notify(a, t, kind),
  guardianName: () => state.guardians.map(g => g.name).join(', '),
  autoAlert: () => state.autoAlert,
})
bot.onReply = (from, text) => session.receive(from, text)

const app = new Hono()
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
let pairing: { code: string; expires: number } | null = null

app.get('/health', c => c.json({ ok: true }))

// ── setup page (admin) ──────────────────────────────────────────────────
const setupHtml = readFileSync(new URL('./setup.html', import.meta.url), 'utf8')
app.get('/', c => c.redirect('/setup'))
app.get('/setup', c => c.html(setupHtml))

app.post('/setup/login', async c => {
  const { password } = await c.req.json<{ password: string }>()
  const a = Buffer.from(sha(password ?? '')), b = Buffer.from(sha(ADMIN_PASSWORD))
  if (!timingSafeEqual(a, b)) return c.json({ error: 'wrong password' }, 401)
  await setSignedCookie(c, 'admin', '1', COOKIE_SECRET, { httpOnly: true, sameSite: 'Strict', secure: c.req.url.startsWith('https'), maxAge: 7 * 86400, path: '/' })
  return c.json({ ok: true })
})

const admin = async (c: Context, next: Next) => {
  if ((await getSignedCookie(c, COOKIE_SECRET, 'admin')) !== '1') return c.json({ error: 'login required' }, 401)
  await next()
}
app.use('/setup/api/*', admin)

app.get('/setup/api/status', c =>
  c.json({
    keys: { anthropic: Boolean(process.env.ANTHROPIC_API_KEY), groq: Boolean(process.env.GROQ_API_KEY), telegram: bot.configured },
    bot: { username: bot.username, error: bot.error, invite: bot.inviteLink },
    guardians: state.guardians.map(g => g.name),
    autoAlert: state.autoAlert,
    pairing: pairing && pairing.expires > Date.now() ? pairing : null,
    devices: state.deviceTokens.length,
    view: session.view(),
  }),
)
app.post('/setup/api/settings', async c => {
  const body = await c.req.json<{ autoAlert?: boolean }>()
  if (typeof body.autoAlert === 'boolean') state.autoAlert = body.autoAlert
  save()
  return c.json({ ok: true })
})
app.post('/setup/api/guardians/clear', c => {
  state.guardians = []
  state.inviteCode = randomBytes(9).toString('base64url') // old links stop working
  save()
  return c.json({ ok: true })
})
app.post('/setup/api/pairing', c => {
  pairing = { code: String(randomInt(100000, 1000000)), expires: Date.now() + 10 * 60_000 }
  return c.json(pairing)
})
app.post('/setup/api/devices/revoke', c => {
  state.deviceTokens = []
  save()
  return c.json({ ok: true })
})

/** Feed a scripted call through the same pipeline as live speech, with the same pauses as tools/scam-call.sh. */
let demoRun = 0
app.post('/setup/api/demo', async c => {
  const { script } = await c.req.json<{ script: 'scam' | 'safe' }>()
  const turns = script === 'safe' ? SAFE_CALL.map(caller => ({ caller, hold: 4, wearer: '' })) : SCAM_TURNS
  const run = ++demoRun
  const wait = (s: number) => new Promise(r => setTimeout(r, s * 1000))
  session.start()
  void (async () => {
    for (const t of turns) {
      if (run !== demoRun) return
      await session.ingest(t.caller)
      await wait(t.hold)
      if (run !== demoRun) return
      const reply = t.wearer === LENS ? session.view().assessment.say : t.wearer
      if (reply) await session.ingest(reply)
      await wait(1.5)
    }
  })()
  return c.json({ ok: true, turns: turns.length })
})

// ── glasses app API (paired device) ─────────────────────────────────────
app.use('/api/*', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'OPTIONS'] }))

app.post('/api/pair', async c => {
  const { code } = await c.req.json<{ code: string }>()
  if (!pairing || pairing.expires < Date.now() || code?.trim() !== pairing.code) return c.json({ error: 'invalid or expired code' }, 401)
  pairing = null
  const token = randomBytes(24).toString('base64url')
  state.deviceTokens.push(sha(token))
  save()
  return c.json({ token })
})

const device = async (c: Context, next: Next) => {
  const token = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? ''
  if (!token || !state.deviceTokens.includes(sha(token))) return c.json({ error: 'not paired' }, 401)
  await next()
}
for (const p of ['/api/view', '/api/session/*', '/api/listen', '/api/alert', '/api/dismiss']) app.use(p, device)

app.get('/api/view', c => c.json(session.view()))
app.post('/api/session/start', c => {
  demoRun++ // a live session stops a running demo
  session.start()
  return c.json(session.view())
})
app.post('/api/session/stop', c => {
  session.stop()
  return c.json(session.view())
})

// Whisper's usual inventions on near-silent audio.
const HALLUCINATION = /^(thanks?( you)?( for watching)?|you|bye|okay|\.+|subtitles by.*)[.!]?$/i
let lastText = ''

/** Body: raw PCM s16le 16 kHz mono, a few seconds per chunk. */
app.post('/api/listen', async c => {
  const pcm = Buffer.from(await c.req.arrayBuffer())
  if (!session.listening) session.start()
  if (pcm.length < 16000 || level(pcm) < 0.008) return c.json({ ok: true, heard: '', view: session.view() })
  try {
    const text = await transcribe(pcm, lastText)
    if (text && !HALLUCINATION.test(text)) {
      lastText = text
      await session.ingest(text)
    }
    return c.json({ ok: true, heard: text, view: session.view() })
  } catch (e) {
    return c.json({ ok: false, error: (e as Error).message, view: session.view() })
  }
})

app.post('/api/alert', async c => {
  try {
    await session.alert()
    return c.json({ ok: true, view: session.view() })
  } catch (e) {
    return c.json({ ok: false, error: (e as Error).message }, 400)
  }
})
app.post('/api/dismiss', c => {
  session.dismissMessage()
  return c.json({ ok: true, view: session.view() })
})

await bot.start()
const port = Number(process.env.PORT ?? 8788)
serve({ fetch: app.fetch, port })
console.log(`lifeline server on :${port} · bot ${bot.username ? '@' + bot.username : bot.error || 'not configured'} · claude ${process.env.ANTHROPIC_API_KEY ? 'on' : 'off (rules only)'}`)
