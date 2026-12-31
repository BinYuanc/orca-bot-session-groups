import { arg, bad } from '../shared/value-validation.ts'
import type { Obj } from '../shared/configuration-types.ts'

const project = (x: Obj) => ({
  id: x.id,
  title: typeof x.title === 'string' && x.title ? x.title : '未命名会话',
  home: x.home === true,
  ...(Number.isSafeInteger(x.lastActivityAt) &&
  x.lastActivityAt >= 946684800000 &&
  x.lastActivityAt <= Date.now() + 60000
    ? { lastActivityAt: x.lastActivityAt }
    : {})
})
export type Chat = ReturnType<typeof project>

export type RunOrcaCommand = (args: string[]) => Promise<Obj>

/** Keeps native membership checks and Bot identity resolution in one place. */
export function createSessionDirectory(run: RunOrcaCommand) {
  let totalLocalBots = 0,
    bots = new Map<string, string>(),
    members = new Map<string, Chat[]>()
  const memberIndex = new Map<string, Map<string, Chat>>()
  const owner = (id: any) => {
    if (!arg(id) || !bots.has(id)) bad('请选择当前列表中的本机 Bot')
    return bots.get(id)!
  }
  const ensureOwner = async (id: any) => {
    if (!arg(id) || !bots.has(id)) {
      if (arg(id)) await refreshBots()
      return owner(id)
    }
    return owner(id)
  }
  const rows = async (bot: string) => {
    const a = await run(['bot', 'chats', '--bot', owner(bot)])
    if (!Array.isArray(a.chats)) bad('会话列表格式异常')
    const c = a.chats.filter((x: Obj) => x && !x.closed && arg(x.id)).map(project)
    // Keep ordered rows for rendering and the first matching ID for membership checks.
    const byId = new Map<string, Chat>()
    for (const chat of c) if (!byId.has(chat.id)) byId.set(chat.id, chat)
    members.set(bot, c)
    memberIndex.set(bot, byId)
    return c
  }
  const ensureMembers = async (bot: string, ids: unknown[] = []) => {
    const index = memberIndex.get(bot)
    if (!index || ids.some((id) => arg(id) && !index.has(id))) await rows(bot)
  }
  const known = (bot: string, id: any) => {
    const c = memberIndex.get(bot)?.get(id)
    if (!arg(id) || !c) bad('会话不属于所选 Bot 或已移除，请刷新')
    return c
  }
  const checkOrd = (bot: string, id: any) => {
    const c = known(bot, id)
    if (c.home) bad('主聊天始终置顶，不能隐藏、归组或排序')
    return c
  }
  async function refreshBots() {
    const a = await run(['bot', 'list'])
    if (!Array.isArray(a.bots)) bad('Bot 列表格式异常')
    const local = a.bots.filter(
      (b: Obj) => b && !b.on && !b.onClient && !b.environmentId && arg(b.id) && arg(b.name)
    )
    totalLocalBots = a.bots.filter((b: Obj) => b && !b.on && !b.onClient && !b.environmentId).length
    const names = local.map((b: Obj) => b.name),
      ids = local.map((b: Obj) => b.id)
    bots = new Map(
      local
        .filter(
          (b: Obj) =>
            names.indexOf(b.name) === names.lastIndexOf(b.name) &&
            ids.indexOf(b.id) === ids.lastIndexOf(b.id)
        )
        .map((b: Obj) => [b.id, b.name])
    )
    return [...bots].map(([id, name]) => ({ id, name }))
  }
  async function open(p: Obj) {
    const n = await ensureOwner(p.bot)
    await ensureMembers(p.bot, [p.chat])
    const c = known(p.bot, p.chat)
    await run(['bot', 'chats', 'open', c.id, '--bot', n, '--focus'])
    return { ok: true }
  }
  async function openTarget(p: Obj) {
    await refreshBots()
    const c = (await rows(p.bot)).find((x) => x.id === p.chat)
    if (!c) bad('会话已不存在或不可用')
    await run(['bot', 'chats', 'open', c.id, '--bot', owner(p.bot), '--focus'])
    return { ok: true }
  }
  return {
    run,
    rows,
    owner,
    ensureOwner,
    ensureMembers,
    known,
    checkOrd,
    refreshBots,
    open,
    openTarget,
    botNames: () => bots,
    members,
    totalBots: () => totalLocalBots
  }
}
export type SessionDirectory = ReturnType<typeof createSessionDirectory>
