/**
 * Isolated synthetic worker load probe. Neither local Orca nor its storage is used.
 * Node 24+: node tests/performance/worker-bench.mjs 24 1000 4 8 0 0
 * Optional --root <repo> compares a separate checkout, without modifying it.
 * Positional values: bots, chats/bot, reminder pages/bot, concurrent reads,
 * simulated CLI latency (ms), fail first bot's reminder request (0/1).
 */
import assert from 'node:assert/strict'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

const { values, positionals } = parseArgs({
  options: { root: { type: 'string' } },
  allowPositionals: true
})
const root = values.root ?? fileURLToPath(new URL('../../', import.meta.url))
const { makeApi } = await import(pathToFileURL(resolve(root, 'src/orca-runtime/create-worker-api.ts')))
const input = [10, 100, 1, 4, 0, 0].map((fallback, i) =>
  positionals[i] === undefined ? fallback : Number(positionals[i]))
const [B, N, P, C, D, F] = input
assert(positionals.length <= input.length && input.every(Number.isSafeInteger), 'Expected six integer workload arguments')
assert(B >= 1 && B <= 100 && N >= 2 && N <= 15000 && P >= 0 && P <= 30 && C >= 1 && C <= 64 &&
  D >= 0 && D <= 150 && [0, 1].includes(F), 'Workload arguments exceed safe fixture bounds')
assert(B * N * C <= 250000, 'Limit concurrent synthetic output to 250000 rows for local memory safety')

const now = Date.now()
const bots = Array.from({ length: B }, (_, i) => ({ id: 'b' + i, name: 'b' + i }))
const agents = []
const byBot = new Map()
for (const bot of bots) {
  const chats = Array.from({ length: N }, (_, i) => ({
    id: bot.id + 'c' + i, title: 'Synthetic ' + i, home: i === 0, lastActivityAt: now - i
  }))
  byBot.set(bot.name, chats)
  for (const chat of chats) {
    agents.push({ kind: 'chat', orcaSessionId: chat.id, state: 'done', mainAgentState: 'done', updatedAt: now })
  }
}
let cli = 0, storageReads = 0, overlap = 0, peak = 0
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const storage = new Map()
const api = makeApi({
  get: async key => { storageReads++; return structuredClone(storage.get(key) ?? null) },
  set: async (key, value) => { storage.set(key, structuredClone(value)) }
}, async args => {
  cli++
  peak = Math.max(peak, ++overlap)
  try {
    if (D) await wait(D)
    const bot = args[args.indexOf('--bot') + 1]
    if (args[0] === 'agent') return { agents, truncated: false }
    if (args[1] === 'list') return { bots }
    if (args[1] === 'chats') {
      if (args[2] === 'open') return { opened: true }
      return { chats: byBot.get(bot) }
    }
    if (args[1] === 'item') {
      if (F && bot === 'b0') throw Error('synthetic reminder failure')
      const page = args.includes('--cursor') ? Number(args.at(-1)) : 0
      const count = Math.min(100, P * 100 - page * 100)
      return {
        botId: bot,
        items: Array.from({ length: count }, (_, i) => ({
          uid: 'u' + (i + page * 100), status: 'needs_you',
          chat: { id: bot + 'c' + (1 + (i + page * 100) % (N - 1)) },
          closedAt: null, snoozedUntil: null
        })),
        counts: { needs_you: P * 100 },
        nextCursor: page + 1 < P ? String(page + 1) : null
      }
    }
    throw Error('Unexpected synthetic command: ' + args.join(' '))
  } finally {
    overlap--
  }
})
const phases = []
async function phase(name, fn) {
  const start = performance.now()
  const calls = cli, reads = storageReads
  const out = await fn()
  phases.push([name, Math.round((performance.now() - start) * 10) / 10,
    cli - calls, storageReads - reads, Math.round(process.resourceUsage().maxRSS / 1024)])
  return out
}
const cold = await phase('cold#' + C, async () => {
  const results = await Promise.all(Array.from({ length: C }, () => api.status()))
  assert(results.every(result => result === results[0]), 'Cold readers did not coalesce')
  return results[0]
})
assert.equal(cold.summary.visible, Math.min(24, B) * Math.min(10000, N))
assert.equal(cold.coverage.itemsComplete, !F && P <= 4 && B <= 24)
await phase('warm#' + C, () => Promise.all(Array.from({ length: C }, () => api.status())))
await phase('view', () => api.view({ bot: 'b0' }))
await phase('openWarm', () => api.open({ bot: 'b0', chat: 'b0c' + (N - 1) }))
await phase('openVerified', () => api.openTarget({ bot: 'b0', chat: 'b0c' + (N - 1) }))

const exported = await phase('export', () => api.exportConfig())
exported.bots[0].state.hidden = Array.from({ length: Math.min(N - 1, 14999) }, (_, i) => 'b0c' + (i + 1))
const text = JSON.stringify(exported)
let importSkipped = false
if (text.length <= 500000 && Buffer.byteLength(text, 'utf8') <= 1000000) {
  const preview = await phase('preview', () => api.previewImport({ text }))
  await phase('apply', () => api.applyImport({ token: preview.token }))
} else {
  importSkipped = true
}
console.log(JSON.stringify({
  B, N, P, C, D, F, peak, partial: cold.partial, importSkipped, phases,
  legend: '[phase,ms,fixtureCLI,storageGet,cumulativeProcessPeakRSSMiB]',
  note: 'Synthetic in-memory data and CLI, not actual Orca or production timing.'
}))
