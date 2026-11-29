import { CLEAR, merge, quickFlags, RANK, type Assessment } from './flags.ts'

export interface GuardianMessage {
  from: string
  text: string
  at: number
}

export interface View {
  listening: boolean
  startedAt: number
  assessment: Assessment
  alertedAt: number
  /** Latest reply from the trusted person, shown big on the lens. */
  message: GuardianMessage | null
  guardian: string
  tail: string
  version: number
}

export interface Hooks {
  analyze: (transcript: string) => Promise<Assessment | null>
  /** Send an alert or an update to the trusted person(s). */
  notify: (a: Assessment, transcript: string, kind: 'alert' | 'update') => Promise<void>
  guardianName: () => string
  autoAlert: () => boolean
}

/**
 * One conversation. Transcript chunks come in; each one is checked by the instant rules and
 * then by the model (one call in flight at a time, rerun if text arrived meanwhile).
 * The risk only escalates within a conversation.
 */
export class Session {
  lines: string[] = []
  listening = false
  startedAt = 0
  assessment: Assessment = CLEAR
  alertedAt = 0
  message: GuardianMessage | null = null
  version = 0
  private inflight: Promise<void> | null = null
  private dirty = false
  private notified = new Set<string>()

  constructor(private hooks: Hooks) {}

  get transcript() {
    return this.lines.join(' ')
  }

  start() {
    this.lines = []
    this.listening = true
    this.startedAt = Date.now()
    this.assessment = CLEAR
    this.alertedAt = 0
    this.message = null
    this.notified.clear()
    this.version++
  }

  stop() {
    this.listening = false
    this.version++
  }

  /** Returns once the instant rules ran; the model check continues in the background. */
  async ingest(text: string) {
    text = text.trim()
    if (!text) return
    if (!this.listening) this.start()
    this.lines.push(text)
    if (this.lines.length > 80) this.lines.shift()
    // Rules scan the latest text plus a little context, so a phrase split across chunks still matches.
    await this.apply(quickFlags(this.lines.slice(-2).join(' ')), true)
    this.kick()
  }

  /** Wait for any model check in progress (tests, demo). */
  async settle() {
    while (this.inflight) await this.inflight
  }

  private kick() {
    if (this.inflight) {
      this.dirty = true
      return
    }
    this.inflight = (async () => {
      try {
        do {
          this.dirty = false
          const a = await this.hooks.analyze(this.transcript).catch(e => {
            console.error('[analyze]', (e as Error).message)
            return null
          })
          if (a) await this.apply(a, false)
        } while (this.dirty)
      } finally {
        this.inflight = null
      }
    })()
  }

  private async apply(next: Assessment, fromRules: boolean) {
    const before = this.assessment
    this.assessment = merge(before, next)
    if (JSON.stringify(before) !== JSON.stringify(this.assessment)) this.version++
    if (this.assessment.risk === 'clear') return
    if (this.alertedAt) {
      // The trusted person is already watching: forward each new red flag, even when the lens
      // card stays the same. Rule tactics are fixed strings, so this never repeats one.
      const flag = RANK[this.assessment.risk] > RANK[before.risk] ? this.assessment.tactic : fromRules ? next.tactic : ''
      if (flag && !this.notified.has(flag)) {
        this.notified.add(flag)
        await this.hooks.notify({ ...this.assessment, tactic: flag }, this.transcript, 'update').catch(e => console.error('[notify]', e.message))
      }
    } else if (this.assessment.risk === 'danger' && this.hooks.autoAlert()) {
      await this.alert()
    }
  }

  /** Tap on the glasses: tell the trusted person now, whatever the risk. */
  async alert() {
    const a = this.assessment.risk === 'clear' ? { ...this.assessment, summary: 'No red flag detected yet, but they want you to listen in.' } : this.assessment
    await this.hooks.notify(a, this.transcript, 'alert')
    this.alertedAt = Date.now()
    this.notified.add(a.tactic)
    this.version++
  }

  receive(from: string, text: string) {
    this.message = { from, text: text.slice(0, 80), at: Date.now() }
    this.version++
  }

  dismissMessage() {
    this.message = null
    this.version++
  }

  view(): View {
    return {
      listening: this.listening,
      startedAt: this.startedAt,
      assessment: this.assessment,
      alertedAt: this.alertedAt,
      message: this.message,
      guardian: this.hooks.guardianName(),
      tail: this.transcript.slice(-160),
      version: this.version,
    }
  }
}
