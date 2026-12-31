import type { Obj } from '../shared/configuration-types.ts'
import { bad, arg } from '../shared/value-validation.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'
import type { SessionDirectory } from '../orca-client/local-session-directory.ts'

export function createSessionViewCommands(store: PluginStateStore, directory: SessionDirectory) {
  const { serialize, root, getState, storage } = store
  const { rows, ensureOwner, ensureMembers, checkOrd } = directory
  return {
    async view(p: Obj) {
      const chats = await rows(p.bot),
        r = await root()
      return { chats, state: await getState(r, p.bot), prefs: r.prefs }
    },
    async readAnchor(p: Obj) {
      await ensureOwner(p.bot)
      const a = await storage.get('local.groups.anchor.' + encodeURIComponent(p.bot))
      return a && arg(a.chat) && Number.isSafeInteger(a.offset) && Math.abs(a.offset) <= 4000
        ? { chat: a.chat, offset: a.offset }
        : null
    },
    async saveAnchor(p: Obj) {
      return serialize(async () => {
        await ensureOwner(p.bot)
        await ensureMembers(p.bot, [p.chat])
        checkOrd(p.bot, p.chat)
        if (!Number.isSafeInteger(p.offset) || Math.abs(p.offset) > 4000) bad('滚动位置无效')
        await storage.set('local.groups.anchor.' + encodeURIComponent(p.bot), {
          chat: p.chat,
          offset: p.offset
        })
        return { ok: true }
      })
    }
  }
}
