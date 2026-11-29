import {
  waitForEvenAppBridge,
  TextContainerProperty,
  CreateStartUpPageContainer,
  TextContainerUpgrade,
  OsEventTypeList,
} from '@evenrealities/even_hub_sdk'
import * as api from './api'
import { screen } from './screen'
import { log, mirror, mountUi, setStatus } from './ui'

const POLL_MS = 1500
/** Mic audio is sent in chunks this long: short enough to warn fast, long enough for Whisper. */
const CHUNK_MS = 4000
const FLASH_MS = 3500

const bridge = await waitForEvenAppBridge()

const HEADER = { id: 1, name: 'header' }
const BODY = { id: 2, name: 'card' }
const FOOTER = { id: 3, name: 'footer' }

await bridge.createStartUpPageContainer(
  new CreateStartUpPageContainer({
    containerTotalNum: 3,
    textObject: [
      new TextContainerProperty({ xPosition: 0, yPosition: 0, width: 576, height: 36, paddingLength: 2, borderWidth: 0, containerID: HEADER.id, containerName: HEADER.name, content: 'LIFELINE', textColor: 3, isEventCapture: 0 }),
      new TextContainerProperty({ xPosition: 0, yPosition: 38, width: 576, height: 212, paddingLength: 10, borderWidth: 1, borderColor: 6, borderRadius: 6, containerID: BODY.id, containerName: BODY.name, content: 'Connecting...', textColor: 4, isEventCapture: 1 }),
      new TextContainerProperty({ xPosition: 0, yPosition: 252, width: 576, height: 36, paddingLength: 2, borderWidth: 0, containerID: FOOTER.id, containerName: FOOTER.name, content: '', textColor: 2, isEventCapture: 0 }),
    ],
  }),
)

const shown = { header: '', body: '', footer: '' }
async function put(c: { id: number; name: string }, key: keyof typeof shown, content: string) {
  if (shown[key] === content) return
  shown[key] = content
  await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: c.id, containerName: c.name, content }))
}

// ── state ───────────────────────────────────────────────────────────────
let view: api.View | null = null
let paused = true
let micOn = false
let chunks: Uint8Array[] = []
let flash: { text: string; until: number } | null = null
let busy = false
let lastRisk: api.Risk = 'clear'
let lastMessageAt = 0

async function render() {
  if (!api.config.paired) {
    await put(HEADER, 'header', 'LIFELINE')
    await put(BODY, 'body', 'Not paired yet.\n\nOpen this app on your phone and\nenter the code from your /setup page.')
    await put(FOOTER, 'footer', 'double-tap to exit')
    return
  }
  const now = Date.now()
  if (flash && flash.until < now) flash = null
  const s = screen(view, { paused, now })
  const footer = busy ? '... sending' : flash ? flash.text : s.footer
  mirror(s.header, s.body, footer)
  await put(HEADER, 'header', s.header)
  await put(BODY, 'body', s.body)
  await put(FOOTER, 'footer', footer)
}

function say(text: string) {
  flash = { text, until: Date.now() + FLASH_MS }
  log(text)
  render()
}

function accept(next: api.View) {
  if (next.assessment.risk !== lastRisk) {
    if (next.assessment.risk !== 'clear') log(`Risk ${next.assessment.risk.toUpperCase()}: ${next.assessment.tactic}`)
    lastRisk = next.assessment.risk
  }
  if (next.message && next.message.at !== lastMessageAt) {
    lastMessageAt = next.message.at
    log(`${next.message.from}: ${next.message.text}`)
  }
  view = next
  setStatus(paused ? 'paused' : 'listening')
}

async function refresh() {
  if (!api.config.paired) return render()
  try {
    accept(await api.getView())
  } catch (e) {
    if (e instanceof api.NotPaired) {
      api.unpair()
      mountUi(boot)
    }
    setStatus('offline', 'err')
  }
  render()
}

// ── microphone ──────────────────────────────────────────────────────────
async function startListening() {
  if (micOn) return
  try {
    accept(await api.startSession())
  } catch (e) {
    return say('x ' + (e as Error).message)
  }
  chunks = []
  micOn = true
  paused = false
  await bridge.audioControl(true)
  render()
}

async function stopListening() {
  if (!micOn) return
  micOn = false
  paused = true
  await bridge.audioControl(false)
  chunks = []
  api.stopSession().then(accept).catch(() => {})
  render()
}

/** Ship whatever audio arrived since the last tick. */
async function flushAudio() {
  if (!micOn || !chunks.length) return
  const pcm = concat(chunks)
  chunks = []
  try {
    const r = await api.listen(pcm)
    if (r.heard) log(`heard: ${r.heard}`)
    accept(r.view)
    render()
  } catch (e) {
    setStatus('offline', 'err')
    log('x ' + (e as Error).message)
  }
}

function concat(list: Uint8Array[]) {
  const out = new Uint8Array(list.reduce((n, c) => n + c.length, 0))
  let o = 0
  for (const c of list) {
    out.set(c, o)
    o += c.length
  }
  return out
}

// ── actions ─────────────────────────────────────────────────────────────
async function tap() {
  if (busy || !view) return
  if (view.message && Date.now() - view.message.at < 30_000) {
    accept(await api.dismiss().catch(() => view!))
    return render()
  }
  if (!view.guardian) return say('Link a trusted person on /setup')
  busy = true
  render()
  try {
    accept(await api.alert())
    say(`Sent to ${view.guardian.split(',')[0]}`)
  } catch (e) {
    say('x ' + (e as Error).message)
  } finally {
    busy = false
    render()
  }
}

// ── input ───────────────────────────────────────────────────────────────
// CLICK_EVENT is 0 and protobuf drops zero values, so a tap arrives with eventType
// undefined; resolve the default only when the envelope exists (see the asr template).
function typeOf(env?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!env) return null
  return env.eventType ?? OsEventTypeList.CLICK_EVENT
}

const unsubscribe = bridge.onEvenHubEvent(event => {
  const pcm = event.audioEvent?.audioPcm
  if (pcm) {
    if (micOn) chunks.push(pcm)
    return
  }
  const sys = typeOf(event.sysEvent)
  const text = typeOf(event.textEvent)
  const is = (t: OsEventTypeList) => sys === t || text === t

  if (is(OsEventTypeList.DOUBLE_CLICK_EVENT)) {
    cleanup()
    return void bridge.shutDownPageContainer(1)
  }
  if (sys === OsEventTypeList.LONG_PRESS_EVENT) return void (paused ? startListening() : stopListening())
  if (sys === OsEventTypeList.SYSTEM_EXIT_EVENT || sys === OsEventTypeList.ABNORMAL_EXIT_EVENT) return cleanup()
  if (is(OsEventTypeList.CLICK_EVENT)) return void tap()
})

let timers: number[] = []
function cleanup() {
  timers.forEach(clearInterval)
  timers = []
  if (micOn) bridge.audioControl(false)
  micOn = false
  unsubscribe()
}
window.addEventListener('beforeunload', cleanup)

/** After pairing (or on launch when already paired): start listening right away. */
async function boot() {
  await refresh()
  if (api.config.paired) await startListening()
}

mountUi(boot)
await boot()
timers.push(window.setInterval(refresh, POLL_MS), window.setInterval(flushAudio, CHUNK_MS), window.setInterval(render, 1000))
