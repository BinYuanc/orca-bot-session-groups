/** Only projected local Orca metadata; no status data is persisted. */
type Obj = Record<string, any>
type Bot = { id: string; name: string }
type State = 'needs' | 'working' | 'done' | 'idle' | 'unknown'
type Chat = { id: string; title: string; home: boolean; lastActivityAt?: number }
const valid = (x: any): x is string =>
  typeof x === 'string' &&
  x.length > 0 &&
  x.length <= 512 &&
  !x.startsWith('-') &&
  !/[\x00-\x1f]/.test(x)
const timestamp = (x: any, now: number) =>
  Number.isSafeInteger(x) && x >= 946684800000 && x <= now + 60000
const project = (c: Obj, now: number): Chat => ({
  id: c.id,
  title: typeof c.title === 'string' && c.title ? c.title.slice(0, 240) : '未命名会话',
  home: c.home === true,
  ...(timestamp(c.lastActivityAt, now) ? { lastActivityAt: c.lastActivityAt } : {})
})
async function bounded<T>(f: () => Promise<T>, ms = 6000): Promise<T> {
  let timer: any
  try {
    return await Promise.race([
      f(),
      new Promise<T>((_, rej) => (timer = setTimeout(() => rej(Error('状态读取超时')), ms)))
    ])
  } finally {
    clearTimeout(timer)
  }
}
export async function collectStatus(
  run: (a: string[]) => Promise<Obj>,
  bots: Bot[],
  hidden: (bot: string) => Promise<string[]>,
  now = Date.now(),
  totalBots = bots.length
) {
  const deadline = Date.now() + 18000,
    read = (a: string[]) => {
      const ms = Math.min(6000, deadline - Date.now())
      return ms <= 0 ? Promise.reject(Error('状态读取超时')) : bounded(() => run(a), ms)
    }
  const cohort = bots.slice(0, 24),
    agentPromise = read(['agent', 'list']).catch(() => null)
  const results: Obj[] = Array(cohort.length)
  let cursor = 0
  async function task(b: Bot): Promise<Obj> {
    let chats: Chat[] | null = null,
      hiddenSet = new Set<string>(),
      hiddenKnown = true,
      itemsComplete = true,
      chatComplete = true
    try {
      const x = await read(['bot', 'chats', '--bot', b.name])
      if (!Array.isArray(x.chats)) throw Error()
      const raw = x.chats.filter((c) => c && !c.closed && valid(c.id))
      if (raw.length > 10000) chatComplete = false
      const dedup = new Map<string, Chat>()
      for (const c of raw.slice(0, 10000))
        if (!dedup.has(c.id)) dedup.set(c.id, project(c, now))
        else chatComplete = false
      chats = [...dedup.values()]
    } catch {
      chatComplete = false
    }
    try {
      hiddenSet = new Set(await hidden(b.id))
    } catch {
      hiddenKnown = false
    }
    const ids = new Set((chats || []).map((c) => c.id)),
      uid = new Map<string, string>(),
      observed = new Map<string, string>(),
      conflicts = new Set<string>(),
      seenCursors = new Set<string>()
    let next: string | undefined,
      seenRows = 0,
      expected: number | undefined
    if (chats !== null)
      for (let page = 0; page < 4; page++) {
        try {
          const x = await read([
            'bot',
            'item',
            'list',
            '--bot',
            b.name,
            '--status',
            'needs-you',
            '--limit',
            '100',
            ...(next ? ['--cursor', next] : [])
          ])
          if (x.botId !== b.id || !Array.isArray(x.items) || x.items.length > 100) throw Error()
          seenRows += x.items.length
          if (x.counts && typeof x.counts === 'object')
            expected =
              Number.isSafeInteger(x.counts.needs_you) && x.counts.needs_you >= 0
                ? x.counts.needs_you
                : x.counts.needs_you === undefined
                  ? 0
                  : undefined
          for (const i of x.items) {
            if (!i || i.status !== 'needs_you' || !valid(i.uid) || !valid(i.chat?.id)) {
              itemsComplete = false
              continue
            }
            if (!ids.has(i.chat.id)) continue
            if (i.closedAt !== null && i.closedAt !== undefined) continue
            const snooze = i.snoozedUntil
            if (snooze !== null) {
              if (!timestamp(snooze, now) && !(Number.isSafeInteger(snooze) && snooze > now)) {
                itemsComplete = false
                continue
              }
            }
            const prior = observed.get(i.uid)
            if (prior && prior !== i.chat.id) conflicts.add(i.uid)
            else observed.set(i.uid, i.chat.id)
            if (snooze !== null && snooze > now) continue
            const old = uid.get(i.uid)
            if (old && old !== i.chat.id) conflicts.add(i.uid)
            else uid.set(i.uid, i.chat.id)
          }
          const c = x.nextCursor
          if (c === undefined || c === null || c === '') {
            if (expected === undefined || seenRows < expected) itemsComplete = false
            break
          }
          if (
            typeof c !== 'string' ||
            !c ||
            c.length > 8192 ||
            c.startsWith('-') ||
            /[\x00-\x1f]/.test(c) ||
            seenCursors.has(c) ||
            page === 3
          ) {
            itemsComplete = false
            break
          }
          seenCursors.add(c)
          next = c
        } catch {
          itemsComplete = false
          break
        }
      }
    else itemsComplete = false
    const need = new Map<string, string[]>(),
      allItems = new Map<string, string[]>()
    for (const [u, id] of uid) if (!conflicts.has(u)) need.set(id, [...(need.get(id) || []), u])
    for (const [u, id] of observed)
      if (!conflicts.has(u)) allItems.set(id, [...(allItems.get(id) || []), u])
    if (conflicts.size) itemsComplete = false
    return {
      bot: b.id,
      name: b.name,
      chatComplete,
      itemsComplete,
      hiddenKnown,
      chats: (chats || []).map((c) => ({
        ...c,
        hidden: hiddenKnown ? hiddenSet.has(c.id) : null,
        needsCount: (need.get(c.id) || []).length,
        needsIds: (need.get(c.id) || []).sort(),
        observedIds: (allItems.get(c.id) || []).sort()
      }))
    }
  }
  async function work() {
    while (cursor < cohort.length) {
      const i = cursor++
      results[i] = await task(cohort[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, cohort.length) }, () => work()))
  const agents = await agentPromise,
    agentComplete = !!agents && Array.isArray(agents.agents) && agents.truncated === false
  const allChats = new Map<string, number>()
  for (const b of results)
    for (const c of b.chats) allChats.set(c.id, (allChats.get(c.id) || 0) + 1)
  const matches = new Map<string, Obj[]>()
  if (agentComplete)
    for (const a of agents!.agents) {
      if (a?.kind !== 'chat' || !valid(a.orcaSessionId)) continue
      const m = matches.get(a.orcaSessionId) || []
      m.push(a)
      matches.set(a.orcaSessionId, m)
    }
  const summary = { needs: 0, working: 0, done: 0, idle: 0, unknown: 0, visible: 0 }
  const completeChats = results.every((b) => b.chatComplete) && results.length === totalBots
  for (const b of results)
    for (const c of b.chats) {
      const a = matches.get(c.id),
        raw = completeChats && allChats.get(c.id) === 1 && a?.length === 1 ? a[0] : null
      let state: State = 'unknown',
        source = '未确认'
      let awaiting = false,
        agentObserved = false
      if (raw && timestamp(raw.updatedAt, now) && raw.state === raw.mainAgentState) {
        agentObserved = ['working', 'waiting', 'done', 'idle'].includes(raw.state)
        if (raw.state === 'working') {
          state = 'working'
          source = 'Orca 报告正在运行'
        } else if (raw.state === 'waiting') {
          awaiting = true
        } else if (raw.state === 'done' && b.itemsComplete) {
          state = 'done'
          source = 'Orca 报告已完成'
        } else if (raw.state === 'idle' && b.itemsComplete) {
          state = 'idle'
          source = 'Orca 明确报告空闲'
        }
      }
      if (c.needsCount > 0 || awaiting) {
        state = 'needs'
        source = c.needsCount > 0 ? '待办明确需要你' : 'Orca 明确报告等待用户'
      }
      c.state = state
      c.source = source
      c.waiting = awaiting
      c.agentObserved = agentObserved
      c.itemComplete = b.itemsComplete
      summary[state]++
      summary.visible++
    }
  return {
    at: Date.now(),
    bots: results,
    summary,
    coverage: {
      totalBots,
      checkedBots: results.length,
      chatsComplete: completeChats,
      agentComplete,
      itemsComplete: results.every((b) => b.itemsComplete) && results.length === totalBots,
      asksIncluded: false
    },
    partial:
      !completeChats ||
      !agentComplete ||
      results.some((b) => !b.itemsComplete) ||
      summary.unknown > 0
  }
}
