import { createHash, randomUUID } from 'node:crypto'
import type { Obj, ChatMeta } from '../shared/configuration-types.ts'
import { chatMetaIndex, chatPresentation } from '../domain-model/group-state-schema.ts'
import { arg, bad, exact, uniq } from '../shared/value-validation.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'
import type { SessionDirectory } from '../orca-client/local-session-directory.ts'
import { collectStatus } from './collect-session-status.ts'

export function createSessionStatusService(store: PluginStateStore, directory: SessionDirectory) {
  const { serialize, root, getState, storage, getQueueVersion } = store
  const { run } = directory
  let statusFlight: Promise<any> | null = null,
    hotFlight: Promise<any> | null = null,
    hotBarrier = -1,
    lastStatus: any = null
  // Opaque presentation-only waiting episode; never used as an authorization token.
  // Positive new evidence advances it; unknown/partial coverage cannot end it.
  type WaitEpisode = { id: string; ids: Set<string>; agent: boolean; active: boolean; cycle: number }
  const episodes = new Map<string, WaitEpisode>()
  const episodeId = (b: Obj, c: Obj, cycle: number) =>
    createHash('sha256').update(JSON.stringify(['relay', b.bot, c.id, [...c.needsIds].sort(), c.waiting, cycle])).digest('hex').slice(0,24)
  const retainEpisode = (b: Obj, c: Obj, reconcile: boolean) => {
    const key = JSON.stringify([b.bot, c.id]), prior = episodes.get(key)
    if (!reconcile) return c.state === 'needs' ? prior?.id ?? episodeId(b,c,0) : null
    if (c.state === 'needs') {
      const cycle = prior ? prior.cycle + (prior.active ? 0 : 1) : 0
      const ids = new Set<string>(c.itemComplete ? [...(prior?.ids ?? [])].filter(id => c.observedIds.includes(id)) : prior?.ids ?? [])
      const newEvidence = !prior?.active || c.needsIds.some((id:string) => !prior.ids.has(id)) || (c.waiting && !prior.agent)
      for (const id of c.needsIds) ids.add(id)
      const next = { id: newEvidence ? episodeId(b,c,cycle) : prior!.id, ids, agent: c.agentObserved ? Boolean(c.waiting) : Boolean(c.waiting || prior?.agent), active: true, cycle }
      if (!prior && episodes.size >= 15000) { const oldest = episodes.keys().next().value; if (oldest !== undefined) episodes.delete(oldest) }
      episodes.set(key,next)
      return next.id
    }
    if (prior?.active && c.itemComplete && ![...prior.ids].some(id => c.observedIds.includes(id)) && (!prior.agent || c.agentObserved && !c.waiting)) {
      episodes.set(key,{...prior,ids:new Set(),agent:false,active:false})
    }
    return null
  }
  const DISMISS = 'local.groups.dismiss.v1'
  type Dismiss = { bot: string; chat: string; ids: string[]; agent: boolean; nonce?: string }
  const dismissKey = (bot: string, chat: string) => JSON.stringify([bot, chat])
  const dismissed = async (): Promise<Dismiss[]> => {
    const raw = await storage.get(DISMISS)
    if (raw == null) return []
    if (
      !Array.isArray(raw) ||
      raw.length > 15000 ||
      !raw.every(
        (d) =>
          exact(d, ['bot', 'chat', 'ids', 'agent', 'nonce']) &&
          (d.nonce === undefined || arg(d.nonce)) &&
          arg(d.bot) &&
          arg(d.chat) &&
          typeof d.agent === 'boolean' &&
          Array.isArray(d.ids) &&
          d.ids.length <= 400 &&
          d.ids.every(arg) &&
          uniq(d.ids)
      ) ||
      !uniq(raw.map((d) => dismissKey(d.bot, d.chat)))
    )
      bad('提醒记录异常，未修改原记录')
    return raw
  }
  const token = (snap: Obj, b: Obj, c: Obj) =>
    createHash('sha256')
      .update(JSON.stringify([snap.at, b.bot, c.id, c.needsIds, c.waiting]))
      .digest('hex')
  const isDismissed = (c: Obj, rec: Dismiss | undefined) =>
    c.state === 'needs' &&
    !!rec &&
    c.needsIds.every((id) => rec.ids.includes(id)) &&
    (!c.waiting || rec.agent)
  const restoreToken = (snap: Obj, b: Obj, c: Obj, rec: Dismiss) =>
    createHash('sha256')
      .update(
        JSON.stringify(['restore', token(snap, b, c), rec.nonce ?? 'legacy', rec.ids, rec.agent])
      )
      .digest('hex')
  const decorate = async (snap: Obj, reconcile = false) => {
    const old = await dismissed(),
      index = new Map(old.map((d) => [dismissKey(d.bot, d.chat), d]))
    let changed = false,
      count = 0
    const result = structuredClone(snap),
      config = await root(),
      slotMap = new Map(config.slots.map((s) => [dismissKey(s.bot, s.chat), s.slot]))
    for (const b of result.bots) {
      let hidden: Set<string> | null = null
      let metadata: Map<string, ChatMeta> | undefined
      try {
        const state = await getState(config, b.bot)
        hidden = new Set(state.hidden)
        metadata = state.chatMeta.length ? chatMetaIndex(state) : undefined
      } catch {}
      for (const c of b.chats) {
        c.hidden = hidden ? hidden.has(c.id) : null
        const meta = c.home ? undefined : metadata?.get(c.id)
        if (meta) {
          const presentation = chatPresentation(c, meta)
          if (meta.alias !== undefined) {
            c.alias = presentation.alias
            c.displayTitle = presentation.displayTitle
          }
          if (meta.color !== undefined) c.color = presentation.color
          if (meta.pinned) c.pinned = true
        }
        c.slot = slotMap.get(dismissKey(b.bot, c.id)) ?? null
        const k = dismissKey(b.bot, c.id),
          d = index.get(k)
        if (d && reconcile) {
          const ids = c.itemComplete ? d.ids.filter((id) => c.observedIds.includes(id)) : d.ids,
            agent = d.agent && (!c.agentObserved || c.waiting)
          if (ids.length !== d.ids.length || agent !== d.agent) {
            changed = true
            if (ids.length || agent) index.set(k, { ...d, ids, agent })
            else index.delete(k)
          }
        }
        const rec = index.get(k)
        c.dismissed = isDismissed(c, rec)
        if (c.dismissed) count++
        c.dismissToken =
          c.state === 'needs'
            ? c.dismissed
              ? restoreToken(snap, b, c, rec!)
              : token(snap, b, c)
            : null
        c.waitEpisode = retainEpisode(b, c, reconcile)
        delete c.needsIds
        delete c.observedIds
        delete c.agentObserved
      }
    }
    if (changed) await storage.set(DISMISS, [...index.values()])
    result.summary.dismissed = count
    return result
  }
  return {
    getLastStatus: () => lastStatus,
    async status(p: Obj = {}) {
      if (statusFlight) return statusFlight
      if (lastStatus && Date.now() - lastStatus.at < (p.force ? 2500 : 10000)) {
        // Share overlapping hot reads, but never keep a decorated result beyond this flight.
        // A read after any completed serialized mutation must recalculate hidden/slots/dismissals.
        if (!hotFlight || hotBarrier !== getQueueVersion()) {
          const snap = lastStatus
          const promise = serialize(() => decorate(snap)).finally(() => {
            if (hotFlight === promise) hotFlight = null
          })
          hotFlight = promise
          hotBarrier = getQueueVersion()
        }
        return hotFlight
      }
      statusFlight = (async () => {
        try {
          const list = await directory.refreshBots(),
            total = directory.totalBots()
          const r = await root()
          const snap = await collectStatus(
            run,
            list,
            async (bot) => (await getState(r, bot)).hidden,
            Date.now(),
            total
          )
          return await serialize(async () => {
            lastStatus = snap
            return decorate(snap, true)
          })
        } catch {
          return {
            at: Date.now(),
            bots: [],
            summary: { needs: 0, working: 0, done: 0, idle: 0, unknown: 0, visible: 0 },
            coverage: {
              totalBots: 0,
              checkedBots: 0,
              chatsComplete: false,
              agentComplete: false,
              itemsComplete: false,
              asksIncluded: false
            },
            partial: true,
            failed: true
          }
        } finally {
          statusFlight = null
        }
      })()
      return statusFlight
    },
    async dismissReminder(p: Obj) {
      return serialize(async () => {
        const snap = lastStatus
        if (!snap || Date.now() - snap.at > 90000 || !arg(p.bot) || !arg(p.chat))
          bad('提醒已过期，请刷新状态')
        const b = snap.bots.find((b) => b.bot === p.bot),
          c = b?.chats.find((c) => c.id === p.chat)
        if (!c || c.state !== 'needs' || p.token !== token(snap, b, c))
          bad('提醒已变化，请刷新状态')
        const old = await dismissed(),
          prior = old.find((d) => d.bot === p.bot && d.chat === p.chat)
        if (isDismissed(c, prior)) bad('提醒已变化，请刷新状态')
        const ids = [...new Set([...(prior?.ids ?? []), ...c.needsIds])]
        if (ids.length > 400) bad('提醒数量过多，请先刷新状态')
        const next = [
          ...old.filter((d) => d.bot !== p.bot || d.chat !== p.chat),
          { bot: p.bot, chat: p.chat, ids, agent: !!prior?.agent || c.waiting, nonce: randomUUID() }
        ]
        if (next.length > 15000) bad('提醒记录已满，请恢复后重试')
        await storage.set(DISMISS, next)
        return decorate(snap)
      })
    },
    async restoreReminder(p: Obj) {
      return serialize(async () => {
        const snap = lastStatus
        if (!snap || Date.now() - snap.at > 90000 || !arg(p.bot) || !arg(p.chat))
          bad('提醒已过期，请刷新状态')
        const b = snap.bots.find((b) => b.bot === p.bot),
          c = b?.chats.find((c) => c.id === p.chat),
          old = await dismissed(),
          rec = old.find((d) => d.bot === p.bot && d.chat === p.chat)
        if (!c || !rec || !isDismissed(c, rec) || p.token !== restoreToken(snap, b, c, rec))
          bad('提醒已变化，请刷新状态')
        await storage.set(
          DISMISS,
          old.filter((d) => d.bot !== p.bot || d.chat !== p.chat)
        )
        return decorate(snap)
      })
    }
  }
}
