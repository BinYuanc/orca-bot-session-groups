import { randomUUID } from 'node:crypto'
import type { Obj, State, Prefs } from '../shared/configuration-types.ts'
import { bad, arg, uniq, exact, strings, isObj } from '../shared/value-validation.ts'
import { stateOf, chatMetaIndex, chatPresentation } from '../domain-model/group-state-schema.ts'
import type { GroupCommands } from '../groups/session-group-commands.ts'
import { AVATAR_KEYS, aboutText } from '../domain-model/preference-schema.ts'
import type { SessionDirectory } from '../orca-client/local-session-directory.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'

export function createProposalCommands(
  store: PluginStateStore,
  directory: SessionDirectory,
  groups: GroupCommands,
  getLastStatus: () => any
) {
  const { serialize, root, getState, writeState, checkIconBudget, commit } = store
  const { rows, owner } = directory
  const { mutate } = groups
  let lastBridge: {
    receipt: string
    revision: number
    bot: string
    prior: State
    prefs: Prefs
    changedState: boolean
  } | null = null
  const bridgeRead = async (bot: any) => {
    await directory.refreshBots()
    owner(bot)
    const cs = await rows(bot)
    if (!uniq(cs.map((c) => c.id))) bad('会话 ID 重复，请刷新后重试')
    return cs
  }
  const bridgePrepare = async (p: Obj) => {
    if (
      !Number.isSafeInteger(p.revision) ||
      !Array.isArray(p.operations) ||
      !p.operations.length ||
      p.operations.length > 50
    )
      bad('提案版本或操作数量无效')
    const cs = await bridgeRead(p.bot),
      r = await root()
    if (r.rev !== p.revision) bad('配置已变化，请重新预览')
    const s = await getState(r, p.bot),
      prior = structuredClone(s),
      priorPrefs = structuredClone(r.prefs),
      by = new Map(cs.map((c) => [c.id, c])),
      refs = new Map<string, string>(),
      preview: Obj[] = []
    let changedState = false
    const label = (g: string | null) => s.groups.find((x) => x.id === g)?.name ?? '未分组'
    const resolveGroup = (id: any) => {
      if (!arg(id) || (id.startsWith('new:') && !refs.has(id))) bad('分组 ID 无效')
      const g = s.groups.find((g) => g.id === (refs.get(id) ?? id))
      if (!g) bad('目标分组不存在或不属于该 Bot')
      return g
    }
    const colorLabel = (color: string | undefined) => ({auto:'自动',none:'无色',gray:'灰色'}[color ?? 'auto'] ?? color ?? '自动')
    const pinLabel = (pinned: boolean | undefined) => pinned ? '已置顶' : '未置顶'
    const detail = (kind: string, label: string, before: any, after: any) =>
      preview.push({ kind, label, before, after })
    for (const op of p.operations) {
      if (!isObj(op)) bad('无效操作')
      if (op.op === 'createGroup') {
        if (
          !exact(op, ['op', 'name', 'ref']) ||
          (op.ref !== undefined &&
            (!arg(op.ref) ||
              !/^new:[A-Za-z0-9_-]{1,60}$/.test(op.ref) ||
              refs.has(op.ref)))
        )
          bad('分组创建参数无效')
        await mutate(r, s, { bot: p.bot, op: 'create', name: op.name })
        const g = s.groups.at(-1)!
        if (op.ref !== undefined) refs.set(op.ref, g.id)
        detail(op.op, g.name, '不存在', '创建分组')
        changedState = true
      } else if (['moveChats', 'hideChats', 'restoreChats'].includes(op.op)) {
        const moving = op.op === 'moveChats'
        if (!exact(op, moving ? ['op', 'chats', 'group'] : ['op', 'chats'])) bad('会话操作参数无效')
        const ids = strings(op.chats, '会话')
        if (!ids.length || ids.length > 500) bad('一次选择 1 至 500 条会话')
        let target: string | null = null
        if (moving) {
          if (op.group !== null && !arg(op.group)) bad('目标分组无效')
          target = op.group === null ? null : resolveGroup(op.group).id
        }
        for (const id of ids) {
          const c = by.get(id)
          if (!c || c.home) bad('会话不存在、属于其他 Bot 或为主聊天')
          const before = moving
              ? label(s.links.find((x) => x.chat === id)?.group ?? null)
              : s.hidden.includes(id)
                ? '隐藏'
                : '显示',
            after = moving ? label(target) : op.op === 'hideChats' ? '隐藏' : '显示'
          detail(op.op, c.title, before, after)
        }
        await mutate(r, s, {
          bot: p.bot,
          op: moving ? 'batchMove' : op.op === 'hideChats' ? 'batchHide' : 'batchRestore',
          group: target,
          chats: ids
        })
        changedState = true
      } else if (['renameGroup', 'removeGroup', 'setGroupColor', 'setGroupPinned'].includes(op.op)) {
        const field = op.op === 'renameGroup' ? 'name' : op.op === 'setGroupColor' ? 'color' :
          op.op === 'setGroupPinned' ? 'pinned' : null
        if (!exact(op, ['op', 'group', ...(field ? [field] : [])]) ||
          (field !== null && !Object.hasOwn(op, field))) bad('分组操作参数无效')
        const g = resolveGroup(op.group)
        const beforeName = g.name,
          beforeColor = g.color,
          beforePinned = g.pinned,
          remove = op.op === 'removeGroup',
          count = remove ? s.links.filter((link) => link.group === g.id).length : 0
        const changed = await mutate(r, s, {
          bot: p.bot, op: op.op === 'renameGroup' ? 'rename' : remove ? 'remove' : op.op,
          group: g.id, ...(field ? { [field]: op[field] } : {})
        })
        if (remove) {
          detail(op.op, '解散分组：' + beforeName, '已关联 ' + count + ' 个会话',
            '解散后全部 ' + count + ' 个会话移至未分组；会话保留、隐藏状态不变')
        } else if (op.op === 'renameGroup') {
          detail(op.op, '重命名分组：' + beforeName, beforeName, g.name)
        } else if (op.op === 'setGroupColor') {
          detail(op.op, '分组颜色：' + beforeName, colorLabel(beforeColor), colorLabel(g.color))
        } else {
          detail(op.op, '分组置顶：' + beforeName, pinLabel(beforePinned), pinLabel(g.pinned))
        }
        changedState = changedState || changed !== false
      } else if (['setChatAlias', 'setChatColor', 'setChatPinned'].includes(op.op)) {
        const field = op.op === 'setChatAlias' ? 'alias' : op.op === 'setChatColor' ? 'color' : 'pinned'
        if (!exact(op, ['op', 'chat', field]) || !Object.hasOwn(op, field) || !arg(op.chat))
          bad('会话操作参数无效')
        const c = by.get(op.chat)
        if (!c || c.home) bad('会话不存在、不属于此 Bot 或为主聊天')
        const old = { ...s.chatMeta.find((m) => m.chat === c.id) }
        const changed = await mutate(r, s, { bot: p.bot, op: op.op, chat: c.id, [field]: op[field] })
        const next = s.chatMeta.find((m) => m.chat === c.id)
        if (op.op === 'setChatAlias') {
          detail(op.op, '会话显示名（仅插件）：' + c.title,
            old.alias ?? c.title, next?.alias ?? c.title)
        } else if (op.op === 'setChatColor') {
          detail(op.op, '会话颜色：' + c.title,
            old.color ?? '继承分组', next?.color ?? '继承分组')
        } else {
          detail(op.op, '组内置顶：' + c.title, pinLabel(old.pinned), pinLabel(next?.pinned))
        }
        changedState = changedState || changed !== false
      } else if (op.op === 'appearance') {
        if (
          !exact(op, ['op', 'patch']) ||
          !exact(op.patch, ['title', 'theme', 'scene', 'avatar']) ||
          !Object.keys(op.patch).length
        )
          bad('外观设置参数无效')
        const x = op.patch,
          next = { ...r.prefs }
        if (Object.hasOwn(x, 'title')) next.aboutText = aboutText(x.title)
        for (const k of ['theme', 'scene'] as const) if (Object.hasOwn(x, k)) next[k] = x[k]
        if (Object.hasOwn(x, 'avatar')) {
          if (!exact(x.avatar, [...AVATAR_KEYS]) || !Object.keys(x.avatar).length)
            bad('自定义形象参数无效')
          next.avatar = { ...next.avatar, ...x.avatar }
        }
        const checked = await store.normalizePreferences(next)
        for (const k of ['aboutText', 'theme', 'scene'] as const)
          if (checked[k] !== r.prefs[k])
            detail(op.op, k === 'aboutText' ? 'title' : k, r.prefs[k], checked[k])
        for (const k of AVATAR_KEYS)
          if (checked.avatar[k] !== r.prefs.avatar[k])
            detail(
              op.op,
              'avatar.' + k,
              r.prefs.avatar[k] ? '原自定义图片' : '默认形象',
              checked.avatar[k] ? '新自定义图片' : '默认形象'
            )
        r.prefs = checked
      } else bad('不支持的提案操作')
    }
    const checked = stateOf(s, true)
    if (changedState) {
      checked.rev++
      writeState(r, p.bot, checked)
    }
    await checkIconBudget(r, {
      ...r,
      prefs: priorPrefs,
      states: [...r.states.filter((x) => x.bot !== p.bot), { bot: p.bot, state: prior }]
    })
    return { r, prior, priorPrefs, changedState, preview }
  }
  return {
    async bridgeRevision() {
      return (await root()).rev
    },
    async bridgeSnapshot(p: Obj) {
      return serialize(async () => {
        const cs = await bridgeRead(p.bot),
          r = await root(),
          s = await getState(r, p.bot),
          lastStatus = getLastStatus(),
          b =
            lastStatus && Date.now() - lastStatus.at <= 90000
              ? lastStatus.bots.find((x) => x.bot === p.bot)
              : null
        const status = new Map((b?.chats ?? []).map((c) => [c.id, c.state])),
          links = new Map(s.links.map((l) => [l.chat, l.group])),
          hidden = new Set(s.hidden),
          meta = chatMetaIndex(s)
        return {
          revision: r.rev,
          bot: { id: p.bot, name: owner(p.bot) },
          groups: s.groups.map((g) => ({ id: g.id, name: g.name, color: g.color ?? 'auto', pinned: !!g.pinned })),
          chats: cs.map((c) => {
            return {
              id: c.id,
              title: c.title,
              ...chatPresentation(c, meta.get(c.id)),
              home: c.home,
              group: c.home ? null : (links.get(c.id) ?? null),
              hidden: !c.home && hidden.has(c.id),
              status: status.get(c.id) ?? 'unknown'
            }
          }),
          appearance: {
            title: r.prefs.aboutText,
            theme: r.prefs.theme,
            scene: r.prefs.scene,
            avatar: Object.fromEntries(AVATAR_KEYS.map((k) => [k, !!r.prefs.avatar[k]]))
          }
        }
      })
    },
    async bridgePlan(p: Obj) {
      return serialize(async () => {
        const x = await bridgePrepare(p)
        return { revision: x.r.rev, preview: x.preview }
      })
    },
    async bridgeApply(p: Obj) {
      return serialize(async () => {
        const x = await bridgePrepare(p)
        if (
          p.expectedPreview !== undefined &&
          JSON.stringify(x.preview) !== JSON.stringify(p.expectedPreview)
        )
          bad('实际预览已变化，请重新确认')
        const fresh = await root()
        if (fresh.rev !== p.revision) bad('配置已变化，请重新预览')
        await commit(x.r, p.guard)
        lastBridge = {
          receipt: randomUUID(),
          revision: x.r.rev,
          bot: p.bot,
          prior: x.prior,
          prefs: x.priorPrefs,
          changedState: x.changedState
        }
        return { revision: x.r.rev, preview: x.preview, receipt: lastBridge.receipt }
      })
    },
    async bridgeUndo(p: Obj) {
      return serialize(async () => {
        const x = lastBridge,
          r = await root()
        if (!x || p.receipt !== x.receipt || p.expectedRevision !== r.rev || r.rev !== x.revision)
          bad('此次提案不能撤销，配置已变化或回执过期')
        if (x.changedState) {
          const s = await getState(r, x.bot)
          writeState(r, x.bot, { ...x.prior, rev: s.rev + 1 })
        }
        r.prefs = x.prefs
        await commit(r, p.guard)
        lastBridge = null
        return { revision: r.rev }
      })
    }
  }
}
