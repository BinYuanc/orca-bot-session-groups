import type { Obj, ChatMeta } from '../shared/configuration-types.ts'
import { chatMetaIndex, chatPresentation } from '../domain-model/group-state-schema.ts'
import type { SessionDirectory, Chat } from '../orca-client/local-session-directory.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'
import { validSlots } from '../domain-model/numbered-slot-schema.ts'
import { bad } from '../shared/value-validation.ts'

export function createNumberedSessionCommands(
  store: PluginStateStore,
  directory: SessionDirectory
) {
  const { serialize, root, getState, commit } = store
  const { rows, owner, run } = directory
  let jumpUntil = 0
  return {
    async listSlots() {
      const r = await root()
      if (!r.slots.length) return { rev: r.rev, slots: [] }
      await directory.refreshBots()
      const map = new Map<
          string,
          { chats: Chat[]; hidden: Set<string>; metadata: Map<string, ChatMeta>; verified: boolean }
        >(),
        targets = [...new Set(r.slots.map((s) => s.bot))]
      let cursor = 0
      const deadline = Date.now() + 15000
      async function scan() {
        while (cursor < targets.length) {
          const id = targets[cursor++]
          if (!directory.botNames().has(id) || Date.now() > deadline) continue
          try {
            const cs = await rows(id),
              h = await getState(r, id)
            map.set(id, {
              chats: cs,
              hidden: new Set(h.hidden),
              metadata: chatMetaIndex(h),
              verified: true
            })
          } catch {}
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, targets.length) }, () => scan()))
      return {
        rev: r.rev,
        slots: r.slots.map((s) => {
          const b = map.get(s.bot),
            c = b?.chats.find((x) => x.id === s.chat)
          return {
            ...s,
            available: !!c,
            title: c?.title ?? null,
            ...chatPresentation(c, b?.metadata.get(s.chat)),
            botName: directory.botNames().get(s.bot) ?? null,
            hidden: c ? b!.hidden.has(s.chat) : null,
            verified: !!b?.verified
          }
        })
      }
    },
    async assignSlot(p: Obj) {
      return serialize(async () => {
        const r = await root()
        if (r.rev !== p.rev) bad('编号配置已变化，请刷新清单')
        if (!Number.isInteger(p.slot) || p.slot < 1 || p.slot > 9) bad('编号只能为 1 至 9')
        await directory.refreshBots()
        owner(p.bot)
        const c = (await rows(p.bot)).find((x) => x.id === p.chat)
        if (!c) bad('会话已不存在或不可用')
        const old = r.slots.find((x) => x.slot === p.slot),
          existing = r.slots.find((x) => x.bot === p.bot && x.chat === p.chat)
        if (old && old.bot === p.bot && old.chat === p.chat) return { ok: true }
        if ((old || existing) && p.confirm !== true) bad('将替换已有编号，请明确确认')
        r.slots = validSlots([
          ...r.slots.filter((x) => x.slot !== p.slot && !(x.bot === p.bot && x.chat === p.chat)),
          { slot: p.slot, bot: p.bot, chat: p.chat }
        ])
        await commit(r)
        return { ok: true }
      })
    },
    async clearSlot(p: Obj) {
      return serialize(async () => {
        const r = await root()
        if (r.rev !== p.rev) bad('编号配置已变化，请刷新清单')
        if (!Number.isInteger(p.slot) || p.slot < 1 || p.slot > 9) bad('编号只能为 1 至 9')
        r.slots = r.slots.filter((x) => x.slot !== p.slot)
        await commit(r)
        return { ok: true }
      })
    },
    async openSlot(p: Obj) {
      const r = await root(),
        s = r.slots.find((x) => x.slot === p.slot)
      if (!s) bad('编号未绑定')
      if (p.expectedBot !== undefined && (s.bot !== p.expectedBot || s.chat !== p.expectedChat))
        bad('编号已更改，请刷新清单')
      return directory.openTarget(s)
    },
    async takeJump() {
      const active = Date.now() < jumpUntil
      jumpUntil = 0
      return { active }
    },
    async requestJump() {
      jumpUntil = Date.now() + 10000
      try {
        await run(['plugin', 'open', 'local.bot-session-groups'])
        return { ok: true }
      } catch (e) {
        jumpUntil = 0
        throw e
      }
    }
  }
}
