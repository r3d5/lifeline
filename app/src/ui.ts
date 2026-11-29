// Phone-side companion screen inside the Even Realities app: pairing, plus a live mirror
// of what the glasses show (handy when recording a demo).
import { config, pair, unpair } from './api'

let mirrorEl: HTMLPreElement
let statusEl: HTMLDivElement
let logEl: HTMLUListElement

export function mountUi(onPaired: () => void) {
  injectStyles()
  const app = document.querySelector<HTMLDivElement>('#app')!
  if (!config.paired) {
    app.innerHTML = `
      <main class="panel">
        <h1>Lifeline</h1>
        <p class="dim">Open your server's <b>/setup</b> page, link your trusted person, then tap <b>Show pairing code</b>.</p>
        <form id="pairForm">
          <label>Server URL<input id="srv" value="${config.server}" autocapitalize="off" spellcheck="false" required></label>
          <label>Pairing code<input id="code" inputmode="numeric" maxlength="6" placeholder="123456" required></label>
          <button>Pair</button>
          <p id="pairErr" class="err"></p>
        </form>
      </main>`
    app.querySelector<HTMLFormElement>('#pairForm')!.onsubmit = async e => {
      e.preventDefault()
      const srv = app.querySelector<HTMLInputElement>('#srv')!.value.trim()
      const code = app.querySelector<HTMLInputElement>('#code')!.value.trim()
      try {
        await pair(srv, code)
        mountUi(onPaired)
        onPaired()
      } catch (err) {
        app.querySelector('#pairErr')!.textContent = (err as Error).message
      }
    }
    return
  }
  app.innerHTML = `
    <main class="panel">
      <header><h1>Lifeline</h1><div id="status" class="status">connecting</div></header>
      <pre id="mirror" class="mirror"></pre>
      <section><h2>Activity</h2><ul id="log"></ul></section>
      <footer>Server: ${config.server} · <a href="#" id="unpair">unpair</a></footer>
    </main>`
  mirrorEl = app.querySelector('#mirror')!
  statusEl = app.querySelector('#status')!
  logEl = app.querySelector('#log')!
  app.querySelector<HTMLAnchorElement>('#unpair')!.onclick = e => {
    e.preventDefault()
    unpair()
    mountUi(onPaired)
  }
}

export function mirror(header: string, body: string, footer: string) {
  if (mirrorEl) mirrorEl.textContent = `${header}\n\n${body}\n\n${footer}`
}

export function setStatus(text: string, kind: 'ok' | 'err' = 'ok') {
  if (!statusEl) return
  statusEl.textContent = text
  statusEl.className = `status ${kind}`
}

export function log(line: string) {
  if (!logEl) return
  const li = document.createElement('li')
  li.textContent = `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}  ${line}`
  logEl.prepend(li)
  while (logEl.children.length > 20) logEl.lastChild!.remove()
}

function injectStyles() {
  if (document.getElementById('ll-style')) return
  const style = document.createElement('style')
  style.id = 'll-style'
  style.textContent = `
    :root { color-scheme: dark; }
    html, body { margin: 0; min-height: 100%; background: #232323; color: #E5E5E5;
      font: 16px/1.45 -apple-system, BlinkMacSystemFont, system-ui, sans-serif; }
    .panel { max-width: 640px; margin: 0 auto; padding: 20px 16px; display: flex; flex-direction: column; gap: 14px; }
    header { display: flex; justify-content: space-between; align-items: center; }
    h1 { font-size: 18px; margin: 0; } h2 { font-size: 13px; color: #919191; margin: 0 0 6px; text-transform: uppercase; letter-spacing: .05em; }
    .dim { color: #A7A7A7; font-size: 14px; } .err { color: #FF453A; }
    form { display: flex; flex-direction: column; gap: 12px; }
    label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #A7A7A7; }
    input { font: inherit; color: #E5E5E5; background: #2E2E2E; border: 1px solid #3E3E3E; border-radius: 10px; padding: 10px; }
    button { font: inherit; font-weight: 600; background: #3CFA44; color: #062b08; border: 0; border-radius: 10px; padding: 12px; }
    .status { font-size: 12px; padding: 3px 10px; border-radius: 999px; border: 1px solid #3E3E3E; color: #A7A7A7; }
    .status.ok { color: #3CFA44; border-color: #3CFA44; } .status.err { color: #FF453A; border-color: #FF453A; }
    .mirror { margin: 0; background: #000; color: #3CFA44; border-radius: 12px; padding: 14px; min-height: 180px;
      font: 14px/1.5 ui-monospace, Menlo, monospace; white-space: pre-wrap; }
    ul { list-style: none; margin: 0; padding: 0; font-size: 14px; color: #C7C7C7; }
    li { padding: 4px 0; border-bottom: 1px solid #2E2E2E; }
    footer { font-size: 12px; color: #7B7B7B; } a { color: #A7A7A7; }
  `
  document.head.appendChild(style)
}
