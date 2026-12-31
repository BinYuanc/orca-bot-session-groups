import { randomUUID } from 'node:crypto'
import type { State, Root, Obj, ChatMeta } from '../shared/configuration-types.ts'
import type { SessionDirectory, Chat } from '../orca-client/local-session-directory.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'
import { bad, strings } from '../shared/value-validation.ts'
import { iconValid, colorOf, colorValid } from '../domain-model/appearance-assets.ts'
import { aliasOf, nameOf, partition } from '../domain-model/group-state-schema.ts'

const recent = (a: Chat, b: Chat) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0)
const pinnedIds = (s: State) => new Set(s.chatMeta.filter((m) => m.pinned).map((m) => m.chat))
const visibleOrder = (rows: Chat[], s: State, group: string | null) => {
  const at = new Map(s.order.map((id, i) => [id, i])),
    map = new Map(s.links.map((x) => [x.chat, x.group])),
    hidden = new Set(s.hidden),
    pinned = pinnedIds(s)
  return rows
    .filter((c) => !c.home && !hidden.has(c.id) && (map.get(c.id) ?? null) === group)
    .sort(
      (a, b) =>
        Number(pinned.has(b.id)) - Number(pinned.has(a.id)) ||
        (at.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (at.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
        recent(a, b)
    )
}

export function createGroupCommands(store: PluginStateStore, directory: SessionDirectory) {
  const { serialize, root, getState, writeState, commit } = store
  const { members, rows, ensureOwner, ensureMembers, checkOrd } = directory
  const mutate = async (r: Root, s: State, p: Obj) => {
    const g = s.groups.find((v) => v.id === p.group),
      unique = (n: string) =>
        n !== '未分组' &&
        !s.groups.some(
          (x) =>
            x.id !== (p.op === 'rename' ? p.group : null) &&
            x.name.toLocaleLowerCase() === n.toLocaleLowerCase()
        )
    if (p.op === 'create' || p.op === 'rename') {
      const n = nameOf(p.name)
      if (!unique(n)) bad('该组名已存在')
      if (p.op === 'create') {
        if (s.groups.length >= 1000) bad('每个 Bot 最多 1000 个分组')
        s.groups.push({ id: randomUUID(), name: n, fold: false })
      } else if (g) g.name = n
      else bad('分组不存在')
    } else if (p.op === 'remove' && g) {
      s.groups = s.groups.filter((x) => x.id !== g.id)
      s.links = s.links.filter((x) => x.group !== g.id)
      s.unfolded = true
    } else if (p.op === 'fold' && p.group === null) s.unfolded = !s.unfolded
    else if (p.op === 'fold' && g) g.fold = !g.fold
    else if (p.op === 'style' && g) {
      if (!colorValid(p.color) || (p.icon !== '' && !iconValid(p.icon))) bad('颜色或图标无效')
      g.color = colorOf(p.color)
      g.icon = p.icon
    } else if (p.op === 'setGroupColor' && g) {
      if (!colorValid(p.color)) bad('分组颜色无效')
      const color = colorOf(p.color)
      if (g.color === color) return false
      g.color = color
    } else if (p.op === 'setGroupPinned' && g) {
      if (typeof p.pinned !== 'boolean') bad('置顶值无效')
      if (!!g.pinned === p.pinned) return false
      g.pinned = p.pinned
      s.groups = partition([...s.groups.filter((x) => x !== g), g])
    } else if (p.op === 'setGroupSort' && g) {
      if (!['recent', 'name', 'manual'].includes(p.sort)) bad('排序方式无效')
      if (g.sort === p.sort) return false
      g.sort = p.sort
    } else if (p.op === 'moveGroupPosition' && g) {
      if (r.prefs.groupSort !== 'manual') bad('仅手动模式可调整分组位置')
      const peers = s.groups.filter((x) => !!x.pinned === !!g.pinned)
      if (!Number.isInteger(p.index) || p.index < 0 || p.index >= peers.length) bad('分组位置无效')
      const i = peers.indexOf(g)
      if (i === p.index) return false
      peers.splice(i, 1)
      peers.splice(p.index, 0, g)
      let k = 0
      s.groups = s.groups.map((x) => (!!x.pinned === !!g.pinned ? peers[k++] : x))
    } else if (['setChatAlias', 'setChatColor', 'setChatPinned'].includes(p.op)) {
      // Identity scope and Home checks are shared by panel and bridge mutations.
      await ensureMembers(p.bot, [p.chat])
      checkOrd(p.bot, p.chat)
      const index = s.chatMeta.findIndex((m) => m.chat === p.chat),
        prior = s.chatMeta[index],
        next: ChatMeta = { ...prior, chat: p.chat }
      if (p.op === 'setChatAlias') {
        if (p.alias === null) delete next.alias
        else next.alias = aliasOf(p.alias)
      } else if (p.op === 'setChatColor') {
        if (p.color === null) delete next.color
        else {
          if (!colorValid(p.color)) bad('会话颜色无效')
          next.color = colorOf(p.color)
        }
      } else {
        if (typeof p.pinned !== 'boolean') bad('会话置顶值无效')
        if (p.pinned) next.pinned = true
        else delete next.pinned
      }
      if (
        prior?.alias === next.alias &&
        prior?.color === next.color &&
        prior?.pinned === next.pinned
      )
        return false
      if (next.alias === undefined && next.color === undefined && next.pinned === undefined)
        s.chatMeta.splice(index, 1)
      else if (index >= 0) s.chatMeta[index] = next
      else s.chatMeta.push(next)
    } else if (p.op === 'chatIcon') {
      checkOrd(p.bot, p.chat)
      if (p.icon !== '' && !iconValid(p.icon)) bad('会话图标无效')
      s.icons = s.icons.filter((x) => x.chat !== p.chat)
      if (p.icon) s.icons.push({ chat: p.chat, icon: p.icon })
    } else if (p.op === 'hide' || p.op === 'restore') {
      checkOrd(p.bot, p.chat)
      s.hidden = s.hidden.filter((x) => x !== p.chat)
      if (p.op === 'hide') s.hidden.push(p.chat)
    } else if (p.op === 'restoreAll') s.hidden = []
    else if (['batchMove', 'batchHide', 'batchRestore'].includes(p.op)) {
      const ids = strings(p.chats, '批量会话')
      if (!ids.length || ids.length > 500) bad('一次选择 1 至 500 条会话')
      for (const id of ids) checkOrd(p.bot, id)
      const idsSet = new Set(ids)
      if (p.op === 'batchMove') {
        if (p.group !== null && !g) bad('目标分组不存在')
        s.links = s.links.filter((l) => !idsSet.has(l.chat))
        if (g) for (const chat of ids) s.links.push({ chat, group: g.id })
        s.order = s.order.filter((i) => !idsSet.has(i))
        s.order.push(...ids)
      } else if (p.op === 'batchHide') {
        const hidden = new Set(s.hidden)
        for (const id of idsSet) hidden.add(id)
        s.hidden = [...hidden]
      } else {
        s.hidden = s.hidden.filter((i) => !idsSet.has(i))
      }
    } else if (p.op === 'move' && (p.group === null || g)) {
      checkOrd(p.bot, p.chat)
      s.links = s.links.filter((x) => x.chat !== p.chat)
      if (g) s.links.push({ chat: p.chat, group: g.id })
      s.order = s.order.filter((x) => x !== p.chat)
      s.order.push(p.chat)
    } else if (p.op === 'reorderGroupsExact') {
      if (r.prefs.groupSort !== 'manual' || p.group !== null) bad('仅手动模式可拖动排序')
      const ids = strings(p.groups, '分组顺序'),
        before = s.groups.map((x) => x.id),
        beforeSet = new Set(before)
      if (ids.length !== before.length || ids.some((id) => !beforeSet.has(id)))
        bad('分组列表已变化，请刷新后重试')
      if (JSON.stringify(ids) === JSON.stringify(before)) return false
      const by = new Map(s.groups.map((x) => [x.id, x]))
      const next = ids.map((id) => by.get(id)!)
      if (next.some((x, i) => !!x.pinned !== !!s.groups[i].pinned))
        bad('置顶与普通分组不能跨区排序')
      s.groups = next
    } else if (p.op === 'reorderChatsExact' && (p.group === null || g)) {
      if ((g?.sort ?? r.prefs.chatSort) !== 'manual') bad('仅手动模式可拖动排序')
      const ids = strings(p.chats, '会话顺序'),
        live = await rows(p.bot),
        before = visibleOrder(live, s, p.group).map((c) => c.id),
        target = new Set(before)
      if (ids.length !== before.length || ids.some((id) => !target.has(id)))
        bad('组内会话列表已变化，请刷新后重试')
      const pinned = pinnedIds(s)
      if (ids.some((id, i) => pinned.has(id) !== pinned.has(before[i])))
        bad('置顶与普通会话不能跨区排序')
      if (JSON.stringify(ids) === JSON.stringify(before)) return false
      let i = 0
      const order = s.order.map((id) => (target.has(id) ? ids[i++] : id))
      order.push(...ids.slice(i))
      s.order = order
    } else if (p.op === 'reorderGroup' && g) {
      if (!['up', 'down'].includes(p.direction)) bad('排序方向无效')
      const i = s.groups.indexOf(g),
        j = i + (p.direction === 'up' ? -1 : 1)
      if (
        r.prefs.groupSort !== 'manual' ||
        j < 0 ||
        j >= s.groups.length ||
        !!s.groups[j].pinned !== !!g.pinned
      )
        bad('已到边界或非手动模式')
      ;[s.groups[i], s.groups[j]] = [s.groups[j], s.groups[i]]
    } else if (p.op === 'reorderChat' && (p.group === null || g)) {
      if (g?.sort && g.sort !== 'manual') bad('仅手动模式可排序')
      checkOrd(p.bot, p.chat)
      if (!['up', 'down'].includes(p.direction)) bad('排序方向无效')
      const a = visibleOrder(members.get(p.bot) ?? [], s, p.group).map((c) => c.id),
        i = a.indexOf(p.chat),
        j = i + (p.direction === 'up' ? -1 : 1)
      if (i < 0 || j < 0 || j >= a.length) bad('会话不在当前组或已到边界')
      const pinned = pinnedIds(s)
      if (pinned.has(a[i]) !== pinned.has(a[j])) bad('置顶与普通会话不能跨区排序')
      ;[a[i], a[j]] = [a[j], a[i]]
      const target = new Set(a)
      s.order = [...s.order.filter((x) => !target.has(x)), ...a]
    } else bad('分组不存在或操作无效')
    return true
  }
  async function change(p: Obj) {
    return serialize(async () => {
      await ensureOwner(p.bot)
      const r = await root(),
        s = await getState(r, p.bot)
      if (s.rev !== p.rev) bad('分组已在别处更新，请刷新后重试')
      if (
        [
          'chatIcon',
          'hide',
          'restore',
          'move',
          'reorderChat',
          'batchMove',
          'batchHide',
          'batchRestore'
        ].includes(p.op)
      ) {
        const ids = Array.isArray(p.chats) ? p.chats : p.chat !== undefined ? [p.chat] : []
        await ensureMembers(p.bot, ids)
      }
      if (!(await mutate(r, s, p))) return s
      s.rev++
      writeState(r, p.bot, s)
      await commit(r)
      return s
    })
  }
  return { mutate, change }
}
export type GroupCommands = ReturnType<typeof createGroupCommands>
