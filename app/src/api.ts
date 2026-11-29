const DEFAULT_SERVER = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? 'http://localhost:8788'
const K_SERVER = 'lifeline.server'
const K_TOKEN = 'lifeline.token'

export type Risk = 'clear' | 'caution' | 'danger'

export interface View {
  listening: boolean
  startedAt: number
  assessment: { risk: Risk; scamType: string; tactic: string; say: string; summary: string }
  alertedAt: number
  message: { from: string; text: string; at: number } | null
  guardian: string
  tail: string
  version: number
}

export const config = {
  get server(): string {
    return localStorage.getItem(K_SERVER) || DEFAULT_SERVER
  },
  get token(): string {
    // VITE_DEV_TOKEN lets the desktop simulator skip pairing; never set in production builds.
    return localStorage.getItem(K_TOKEN) ?? (import.meta.env.DEV ? ((import.meta.env.VITE_DEV_TOKEN as string) ?? '') : '')
  },
  get paired(): boolean {
    return Boolean(this.token)
  },
}

export class NotPaired extends Error {}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(config.server + path, {
    ...init,
    headers: { Authorization: `Bearer ${config.token}`, ...(typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  })
  if (res.status === 401) throw new NotPaired()
  const json = await res.json()
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `HTTP ${res.status}`)
  return json
}

export async function pair(server: string, code: string) {
  const res = await fetch(server.replace(/\/$/, '') + '/api/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error ?? 'pairing failed')
  localStorage.setItem(K_SERVER, server.replace(/\/$/, ''))
  localStorage.setItem(K_TOKEN, json.token)
}

export function unpair() {
  localStorage.removeItem(K_TOKEN)
}

export const getView = () => call<View>('/api/view')
export const startSession = () => call<View>('/api/session/start', { method: 'POST', body: '{}' })
export const stopSession = () => call<View>('/api/session/stop', { method: 'POST', body: '{}' })
export const alert = () => call<{ view: View }>('/api/alert', { method: 'POST', body: '{}' }).then(r => r.view)
export const dismiss = () => call<{ view: View }>('/api/dismiss', { method: 'POST', body: '{}' }).then(r => r.view)

/** Send a few seconds of mic audio (PCM s16le 16 kHz mono). */
export const listen = (pcm: Uint8Array) =>
  call<{ heard: string; view: View }>('/api/listen', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: new Blob([pcm as BlobPart]),
  })
