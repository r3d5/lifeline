import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface Guardian {
  chatId: number
  name: string
}

export interface State {
  guardians: Guardian[]
  /** Secret in the t.me/<bot>?start=<code> invite link. */
  inviteCode: string
  /** Alert the trusted person automatically on "danger", without waiting for a tap. */
  autoAlert: boolean
  /** sha256 of paired device tokens */
  deviceTokens: string[]
}

const DEFAULTS: State = { guardians: [], inviteCode: '', autoAlert: false, deviceTokens: [] }
const FILE = process.env.DATA_FILE ?? 'data/state.json'

function load(): State {
  try {
    return { ...DEFAULTS, ...JSON.parse(readFileSync(FILE, 'utf8')) }
  } catch {
    return structuredClone(DEFAULTS)
  }
}

export const state: State = load()
if (!state.inviteCode) state.inviteCode = randomBytes(9).toString('base64url')

let timer: NodeJS.Timeout | undefined
/** Debounced atomic write: tmp file + rename. */
export function save() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    mkdirSync(dirname(FILE), { recursive: true })
    writeFileSync(FILE + '.tmp', JSON.stringify(state, null, 1))
    renameSync(FILE + '.tmp', FILE)
  }, 200)
}
save()
