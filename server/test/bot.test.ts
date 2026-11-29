import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DATA_FILE = join(tmpdir(), `lifeline-test-${process.pid}.json`)
const { Bot } = await import('../src/bot.ts')
const { state } = await import('../src/store.ts')

function fakeBot() {
  const bot = new Bot('test-token')
  const calls: { method: string; body: any }[] = []
  bot.call = async (method: string, body: any = {}) => void calls.push({ method, body }) as any
  const replies: string[] = []
  bot.onReply = (from, text) => replies.push(`${from}: ${text}`)
  return { bot, calls, replies }
}

test('only the invite link links a guardian', async () => {
  state.guardians = []
  const { bot } = fakeBot()
  await bot.handle({ update_id: 1, message: { chat: { id: 7 }, from: { first_name: 'Eve' }, text: '/start wrong' } })
  assert.equal(state.guardians.length, 0)
  await bot.handle({ update_id: 2, message: { chat: { id: 9 }, from: { first_name: 'Anna' }, text: `/start ${state.inviteCode}` } })
  assert.deepEqual(state.guardians, [{ chatId: 9, name: 'Anna' }])
})

test('guardian text and buttons reach the lens; strangers are ignored', async () => {
  state.guardians = [{ chatId: 9, name: 'Anna' }]
  const { bot, replies } = fakeBot()
  await bot.handle({ update_id: 3, message: { chat: { id: 9 }, text: 'Hang up, call me' } })
  await bot.handle({ update_id: 4, message: { chat: { id: 5 }, text: 'send money' } })
  await bot.handle({ update_id: 5, callback_query: { id: 'q', data: 'hang', message: { chat: { id: 9 }, message_id: 1 }, from: {} } })
  assert.deepEqual(replies, ['Anna: Hang up, call me', 'Anna: HANG UP NOW'])
})

test('alert goes to every guardian with reply buttons', async () => {
  state.guardians = [{ chatId: 9, name: 'Anna' }, { chatId: 10, name: 'Max' }]
  const { bot, calls } = fakeBot()
  await bot.notify({ risk: 'danger', scamType: 'Fake bank', tactic: 'Asks for code', say: 'Goodbye', summary: 'Caller says they are the bank.' }, 'read me the code', 'alert')
  assert.equal(calls.length, 2)
  assert.match(calls[0].body.text, /Likely scam: Fake bank/)
  assert.ok(calls[0].body.reply_markup.inline_keyboard.flat().some((b: any) => b.callback_data === 'hang'))
})
