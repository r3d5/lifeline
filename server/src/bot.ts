import type { Assessment } from './flags.ts'
import { save, state } from './store.ts'

/** One-tap answers the trusted person can send back to the lens. */
export const REPLIES: Record<string, string> = {
  hang: 'HANG UP NOW',
  callback: 'Say you will call back',
  wait: "Don't pay. Calling you",
  ok: 'Sounds OK to me',
}

interface Update {
  update_id: number
  message?: { chat: { id: number }; from?: { first_name?: string }; text?: string }
  callback_query?: { id: string; data?: string; message?: { chat: { id: number }; message_id: number }; from: { first_name?: string } }
}

/**
 * Telegram Bot API over plain fetch with long polling, so it runs anywhere without a
 * public webhook URL. The trusted person joins by opening the invite link from /setup.
 */
export class Bot {
  username = ''
  error = ''
  onReply?: (from: string, text: string) => void
  private offset = 0
  private running = false

  constructor(private token = process.env.TELEGRAM_BOT_TOKEN ?? '') {}

  get configured() {
    return Boolean(this.token)
  }

  get inviteLink() {
    return this.username ? `https://t.me/${this.username}?start=${state.inviteCode}` : ''
  }

  async call<T>(method: string, body: object = {}): Promise<T> {
    const res = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = (await res.json()) as { ok: boolean; result: T; description?: string }
    if (!json.ok) throw new Error(`${method}: ${json.description}`)
    return json.result
  }

  async start() {
    if (!this.configured) return
    try {
      this.username = (await this.call<{ username: string }>('getMe')).username
      this.error = ''
    } catch (e) {
      this.error = (e as Error).message
      return
    }
    this.running = true
    console.log(`[bot] @${this.username} polling`)
    void this.loop()
  }

  private async loop() {
    while (this.running) {
      try {
        const updates = await this.call<Update[]>('getUpdates', { offset: this.offset, timeout: 25, allowed_updates: ['message', 'callback_query'] })
        for (const u of updates) {
          this.offset = u.update_id + 1
          await this.handle(u).catch(e => console.error('[bot] handle', e.message))
        }
      } catch (e) {
        console.error('[bot] poll', (e as Error).message)
        await new Promise(r => setTimeout(r, 3000))
      }
    }
  }

  async handle(u: Update) {
    if (u.callback_query) {
      const q = u.callback_query
      const text = REPLIES[q.data ?? '']
      const chatId = q.message?.chat.id
      if (!text || !chatId || !isGuardian(chatId)) return this.call('answerCallbackQuery', { callback_query_id: q.id })
      this.onReply?.(nameOf(chatId), text)
      await this.call('answerCallbackQuery', { callback_query_id: q.id, text: 'Sent to their glasses ✓' })
      await this.call('sendMessage', { chat_id: chatId, text: `✓ On their glasses: “${text}”` })
      return
    }
    const m = u.message
    if (!m?.text) return
    const chatId = m.chat.id
    const start = m.text.match(/^\/start(?:\s+(\S+))?/)
    if (start) {
      if (start[1] !== state.inviteCode) return this.send(chatId, 'This bot only works through a private invite link.')
      if (!isGuardian(chatId)) state.guardians.push({ chatId, name: m.from?.first_name || 'Guardian' })
      save()
      return this.send(chatId, "You're now their Lifeline. When a call sounds like a scam, they tap their glasses and you'll get the details here.\n\nTap a button or type a short message: it appears on their glasses right away.")
    }
    if (!isGuardian(chatId)) return
    this.onReply?.(nameOf(chatId), m.text)
    await this.send(chatId, '✓ On their glasses now.')
  }

  private send(chatId: number, text: string, extra: object = {}) {
    return this.call('sendMessage', { chat_id: chatId, text, ...extra })
  }

  async notify(a: Assessment, transcript: string, kind: 'alert' | 'update') {
    if (!this.configured || !state.guardians.length) throw new Error('no trusted person linked yet')
    const level = a.risk === 'danger' ? '🔴 Likely scam' : a.risk === 'caution' ? '🟠 Warning signs' : '⚪ They want you to listen in'
    const text =
      kind === 'update'
        ? `⚠️ New red flag: ${a.tactic}`
        : [
            `🆘 ${level}${a.scamType ? `: ${a.scamType}` : ''}`,
            ...(a.tactic ? [`Red flag: ${a.tactic}`] : []),
            ...(a.summary ? [a.summary] : []),
            '',
            `What the call sounds like:\n“…${transcript.slice(-350)}”`,
            '',
            'Tap a button or type a message. It shows on their glasses.',
          ].join('\n')
    const keyboard = {
      inline_keyboard: [
        [{ text: '🛑 Hang up now', callback_data: 'hang' }, { text: '📞 Call back later', callback_data: 'callback' }],
        [{ text: "✋ Don't pay, I'm calling", callback_data: 'wait' }, { text: '👍 Sounds OK', callback_data: 'ok' }],
      ],
    }
    await Promise.all(state.guardians.map(g => this.send(g.chatId, text, kind === 'alert' ? { reply_markup: keyboard } : {})))
  }
}

const isGuardian = (chatId: number) => state.guardians.some(g => g.chatId === chatId)
const nameOf = (chatId: number) => state.guardians.find(g => g.chatId === chatId)?.name ?? 'Guardian'
