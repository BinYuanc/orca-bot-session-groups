import { createHash, randomUUID } from 'node:crypto'
import type { Obj } from '../shared/configuration-types.ts'
import { arg, bad, exact, uniq } from '../shared/value-validation.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'
import type { SessionDirectory } from '../orca-client/local-session-directory.ts'
import { collectStatus } from './collect-session-status.ts'

export function createSessionStatusService(store: PluginStateStore, directory: SessionDirectory) {
  const { serialize, root, getState, storage } = store
  const { run } = directory
  let statusFlight: Promise<any> | null = null,
    lastStatus: any = null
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
      try {
        hidden = new Set((await getState(config, b.bot)).hidden)
      } catch {}
      for (const c of b.chats) {
        c.hidden = hidden ? hidden.has(c.id) : null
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
      if (lastStatus && Date.now() - lastStatus.at < (p.force ? 2500 : 10000))
        return serialize(() => decorate(lastStatus))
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
