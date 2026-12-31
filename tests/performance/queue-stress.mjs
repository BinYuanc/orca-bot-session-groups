/**
 * Verify that queued writes and completed writes are never obscured by status-flight reuse.
 * Node 24+: node tests/performance/queue-stress.mjs [--root <separate repo>]
 * Everything is synthetic/in-memory; no Orca binary or filesystem storage.
 */
import assert from 'node:assert/strict'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { root: { type: 'string' } } })
const root = values.root ?? fileURLToPath(new URL('../../', import.meta.url))
const { makeApi } = await import(pathToFileURL(resolve(root, 'src/orca-runtime/create-worker-api.ts')))
const storage = new Map()
const bots = [{ id: 'b', name: 'one' }]
const chats = [{ id: 'home', home: true, title: 'Main' }, { id: 'c', title: 'Synthetic' }]
let calls = 0
const api = makeApi({
  get: async key => structuredClone(storage.get(key) ?? null),
  set: async (key, value) => storage.set(key, structuredClone(value))
}, async args => {
  calls++
  if (args[0] === 'agent') return { agents: [], truncated: false }
  if (args[1] === 'list') return { bots }
  if (args[1] === 'chats') return { chats }
  if (args[1] === 'item') return {
    botId: 'b', items: [{ uid: 'one', status: 'needs_you', chat: { id: 'c' }, closedAt: null, snoozedUntil: null }],
    counts: { needs_you: 1 }
  }
  throw Error('Unexpected synthetic command: ' + args.join(' '))
})
const chat = status => status.bots[0].chats.find(row => row.id === 'c')
const get = async () => chat(await api.status())

await api.status()
await api.view({ bot: 'b' })
const work = []
let expected = false, rev = 0, reads = 0
const start = performance.now()
for (let i = 0; i < 16; i++) {
  expected = !expected
  const intended = expected
  work.push(api.change({ bot: 'b', op: intended ? 'hide' : 'restore', chat: 'c', rev: rev++ }))
  for (let j = 0; j < 4; j++) {
    work.push(api.status().then(status => {
      assert.equal(chat(status).hidden, intended, 'Incorrect read after queued mutation ' + i)
      reads++
    }))
  }
}
await Promise.all(work)
assert.equal(reads, 64)
const ms = Math.round(performance.now() - start)
const before = api.status()
const write = api.change({ bot: 'b', op: 'hide', chat: 'c', rev: rev++ })
const after = api.status()
const [old, , current] = await Promise.all([before, write, after])
assert.equal(chat(old).hidden, false)
assert.equal(chat(current).hidden, true)
assert.equal((await get()).hidden, true)
await api.assignSlot({ rev: (await api.listSlots()).rev, slot: 1, bot: 'b', chat: 'c' })
const numbered = await get()
assert.equal(numbered.slot, 1)
const dismissed = chat(await api.dismissReminder({ bot: 'b', chat: 'c', token: numbered.dismissToken }))
assert(dismissed.dismissed)
assert((await get()).dismissed)
await api.restoreReminder({ bot: 'b', chat: 'c', token: dismissed.dismissToken })
assert(!(await get()).dismissed)
await api.clearSlot({ rev: (await api.listSlots()).rev, slot: 1 })
assert.equal((await get()).slot, null)
await api.change({ bot: 'b', op: 'restore', chat: 'c', rev })
assert.equal((await get()).hidden, false)
console.log(JSON.stringify({
  writes: 16, reads, ms, calls,
  result: 'All 64 reads reflect preceding queued write; completed hide, slot, dismiss, restore and clear writes stay fresh.'
}))
