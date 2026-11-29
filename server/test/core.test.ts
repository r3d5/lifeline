import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLEAR, merge, quickFlags, type Assessment } from '../src/flags.ts'
import { Session } from '../src/session.ts'
import { SAFE_CALL, SCAM_CALL } from '../src/demo.ts'

test('instant rules: concrete asks are danger', () => {
  assert.equal(quickFlags('Can you read me the code we just sent?').risk, 'danger')
  assert.equal(quickFlags('please type your 12 words recovery phrase').risk, 'danger')
  assert.equal(quickFlags('buy two Google Play cards at the store').risk, 'danger')
  assert.equal(quickFlags('move it to a safe account today').risk, 'danger')
  assert.equal(quickFlags('install AnyDesk so I can help').risk, 'danger')
  assert.equal(quickFlags('just send the USDT to this address').risk, 'danger')
})

test('instant rules: pressure is caution, normal talk is clear', () => {
  assert.equal(quickFlags("Don't tell your bank about this call").risk, 'caution')
  assert.equal(quickFlags('there is a warrant for your arrest').risk, 'caution')
  assert.equal(quickFlags('I bought some bitcoin last year, it went up').risk, 'clear')
  assert.equal(quickFlags('See you at the bank on Monday').risk, 'clear')
  for (const line of SAFE_CALL) assert.equal(quickFlags(line).risk, 'clear', line)
})

test('merge only escalates', () => {
  const danger: Assessment = { risk: 'danger', scamType: 'Fake bank', tactic: 'Asks for code', say: 'Goodbye', summary: 's' }
  assert.deepEqual(merge(danger, CLEAR), danger)
  assert.equal(merge(CLEAR, danger).risk, 'danger')
  const caution: Assessment = { ...CLEAR, risk: 'caution', tactic: 'Urgency' }
  assert.equal(merge(caution, danger).tactic, 'Asks for code')
})

function session(opts: { auto?: boolean; analyze?: Assessment | null } = {}) {
  const sent: { kind: string; a: Assessment }[] = []
  const s = new Session({
    analyze: async () => opts.analyze ?? null,
    notify: async (a, _t, kind) => void sent.push({ kind, a }),
    guardianName: () => 'Anna',
    autoAlert: () => Boolean(opts.auto),
  })
  return { s, sent }
}

test('scripted scam call ends in danger with a tactic and a safe line', async () => {
  const { s } = session()
  for (const line of SCAM_CALL) await s.ingest(line)
  await s.settle()
  const a = s.view().assessment
  assert.equal(a.risk, 'danger')
  assert.ok(a.tactic.length > 0 && a.say.length > 0)
})

test('tap alerts once, then each new red flag is forwarded as an update', async () => {
  const { s, sent } = session()
  s.start()
  await s.ingest('This is the bank. Act right now.')
  await s.alert()
  assert.equal(sent[0].kind, 'alert')
  await s.ingest('read me the verification code')
  await s.ingest('read me the verification code again')
  assert.deepEqual(sent.map(x => x.kind), ['alert', 'update'])
  assert.ok(s.view().alertedAt > 0)
})

test('auto-alert fires on danger only when enabled', async () => {
  const off = session({ auto: false })
  await off.s.ingest('send the bitcoin to the new address')
  assert.equal(off.sent.length, 0)
  const on = session({ auto: true })
  await on.s.ingest('send the bitcoin to the new address')
  assert.equal(on.sent[0]?.kind, 'alert')
})

test('model result is merged in after the instant rules', async () => {
  const model: Assessment = { risk: 'danger', scamType: 'Exchange support scam', tactic: 'Fake security team', say: "I'll call Binance myself.", summary: 'x' }
  const { s } = session({ analyze: model })
  await s.ingest('Hello, this is the security team calling about your account.')
  await s.settle()
  assert.equal(s.view().assessment.scamType, 'Exchange support scam')
})

test('guardian reply shows on the view and can be dismissed', () => {
  const { s } = session()
  s.receive('Anna', 'HANG UP NOW')
  assert.equal(s.view().message?.text, 'HANG UP NOW')
  s.dismissMessage()
  assert.equal(s.view().message, null)
})

test('lens card is stable: Claude rewording the same level only adds the scheme name', async () => {
  const model: Assessment = { risk: 'danger', scamType: 'Crypto support scam', tactic: 'Requests your one-time passcode', say: 'Please contact Binance via the app.', summary: 'Caller wants the code.' }
  const { s } = session({ analyze: model })
  await s.ingest('Can you read me the code?')
  const shown = { ...s.view().assessment }
  await s.settle()
  const a = s.view().assessment
  assert.equal(a.tactic, shown.tactic)
  assert.equal(a.say, shown.say)
  assert.equal(a.scamType, 'Crypto support scam')
  assert.equal(a.summary, 'Caller wants the code.')
})
