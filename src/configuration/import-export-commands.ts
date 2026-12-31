import { randomUUID } from 'node:crypto'
import {
  defaults,
  type Prefs,
  type Obj,
  type Slot,
  type State
} from '../shared/configuration-types.ts'
import { bad, exact, uniq, arg } from '../shared/value-validation.ts'
import { stateOf, chatMetaIndex, ordinaryChatIds } from '../domain-model/group-state-schema.ts'
import { iconLabel } from '../domain-model/appearance-assets.ts'
import { AVATAR_KEYS, samePref } from '../domain-model/preference-schema.ts'
import { validSlots } from '../domain-model/numbered-slot-schema.ts'
import type { SessionDirectory } from '../orca-client/local-session-directory.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'

export function createConfigTransferCommands(store: PluginStateStore, directory: SessionDirectory) {
  const { serialize, root, getState, writeState, commit, checkIconBudget } = store
  const { rows, members } = directory
  async function readImport(text: any) {
    if (
      typeof text !== 'string' ||
      text.length > 500000 ||
      Buffer.byteLength(text, 'utf8') > 1000000
    )
      bad('配置为空或超过 1 MB')
    let x: any
    try {
      x = JSON.parse(text)
    } catch {
      bad('JSON 格式错误，请检查后重试')
    }
    if (
      !exact(x, [
        'format',
        'version',
        'preferences',
        'bots',
        'skippedReferences',
        'skippedBots',
        'slots'
      ]) ||
      x.format !== 'orca-session-groups' ||
      x.version !== 1 ||
      !Array.isArray(x.bots) ||
      x.bots.length > 100 ||
      !uniq(x.bots.map((e: any) => e?.bot)) ||
      ['skippedReferences', 'skippedBots'].some(
        (k) => x[k] !== undefined && (!Number.isSafeInteger(x[k]) || x[k] < 0)
      )
    )
      bad('配置格式、版本或 Bot 列表无效')
    const p = await store.normalizePreferences(x.preferences),
      r = await root()
    if (!Object.prototype.hasOwnProperty.call(x.preferences, 'aboutText'))
      p.aboutText = r.prefs.aboutText
    if (!Object.prototype.hasOwnProperty.call(x.preferences, 'theme')) p.theme = r.prefs.theme
    if (!Object.prototype.hasOwnProperty.call(x.preferences, 'scene')) p.scene = r.prefs.scene
    if (!Object.prototype.hasOwnProperty.call(x.preferences, 'avatar')) p.avatar = r.prefs.avatar
    if (!Object.hasOwn(x.preferences, 'selectedPetId')) p.selectedPetId = r.prefs.selectedPetId
    if (!Object.hasOwn(x.preferences, 'flow')) p.flow = r.prefs.flow
    if (!Object.hasOwn(x.preferences, 'runningIconMotion')) p.runningIconMotion = r.prefs.runningIconMotion
    const slots = x.slots === undefined ? r.slots : validSlots(x.slots)
    let groups = 0,
      links = 0,
      hidden = 0,
      oldGroups = 0,
      oldLinks = 0,
      oldHidden = 0,
      changedBots = 0
    const result = [],
      inheritedMetaBots: string[] = [],
      details: Obj[] = []
    let detailCount = 0
    const detail = (x: Obj) => {
      detailCount++
      if (details.length < 300) {
        const clip = (v: any) =>
          typeof v === 'string' && v.length > 500 ? v.slice(0, 500) + '…（内容过长）' : v
        details.push(Object.fromEntries(Object.entries(x).map(([k, v]) => [k, clip(v)])))
      }
    }
    for (const e of x.bots) {
      if (!exact(e, ['bot', 'state']) || !arg(e.bot) || !directory.botNames().has(e.bot))
        bad('存在未知 Bot ID，未导入任何配置')
      const s = stateOf(e.state, true),
        cs = await rows(e.bot),
        allowed = new Set(cs.filter((c) => !c.home).map((c) => c.id))
      for (const id of [
        ...s.links.map((l) => l.chat),
        ...s.hidden,
        ...s.order,
        ...s.icons.map((i) => i.chat)
      ])
        if (!allowed.has(id)) bad('存在未知、已关闭或主聊天 ID，未导入任何配置')
      const old = await getState(r, e.bot)
      if (!Object.hasOwn(e.state, 'chatMeta')) {
        s.chatMeta = old.chatMeta
        inheritedMetaBots.push(e.bot)
      } else if (s.chatMeta.length) {
        const ordinary = ordinaryChatIds(cs)
        if (s.chatMeta.some((m) => !ordinary.has(m.chat)))
          bad('存在未知、已关闭或主聊天个性设置 ID，未导入任何配置')
      }
      oldGroups += old.groups.length
      oldLinks += old.links.length
      oldHidden += old.hidden.length
      if (JSON.stringify({ ...old, rev: 0 }) !== JSON.stringify({ ...s, rev: 0 })) {
        changedBots++
        const bot = directory.botNames().get(e.bot),
          prior = new Map(old.groups.map((g) => [g.id, g])),
          next = new Map(s.groups.map((g) => [g.id, g]))
        for (const g of old.groups) {
          const n = next.get(g.id)
          if (!n) detail({ bot, kind: '分组', label: g.name, before: '存在', after: '移除' })
          else if (JSON.stringify(g) !== JSON.stringify(n))
            detail({
              bot,
              kind: '分组',
              label: g.name,
              before:
                g.name +
                ' / ' +
                (g.color ?? '自动') +
                ' / ' +
                iconLabel(g.icon ?? 'folder') +
                ' / ' +
                (g.fold ? '折叠' : '展开') +
                ' / ' +
                (g.pinned ? '置顶' : '普通') +
                ' / ' +
                (g.sort ?? '全局'),
              after:
                n.name +
                ' / ' +
                (n.color ?? '自动') +
                ' / ' +
                iconLabel(n.icon ?? 'folder') +
                ' / ' +
                (n.fold ? '折叠' : '展开') +
                ' / ' +
                (n.pinned ? '置顶' : '普通') +
                ' / ' +
                (n.sort ?? '全局')
            })
        }
        for (const g of s.groups)
          if (!prior.has(g.id))
            detail({ bot, kind: '分组', label: g.name, before: '不存在', after: '新增' })
        const ol = new Map(old.links.map((l) => [l.chat, l.group])),
          nl = new Map(s.links.map((l) => [l.chat, l.group])),
          oldHiddenIds = new Set(old.hidden),
          newHiddenIds = new Set(s.hidden),
          oldIcons = new Map(old.icons.map((i) => [i.chat, i.icon])),
          newIcons = new Map(s.icons.map((i) => [i.chat, i.icon])),
          oldMeta = chatMetaIndex(old),
          newMeta = chatMetaIndex(s)
        for (const c of cs.filter((c) => !c.home)) {
          const before = prior.get(ol.get(c.id) ?? '')?.name ?? '未分组',
            after = next.get(nl.get(c.id) ?? '')?.name ?? '未分组'
          if (before !== after || ol.get(c.id) !== nl.get(c.id))
            detail({ bot, kind: '会话归组', label: c.title, before, after })
          const oh = oldHiddenIds.has(c.id),
            nh = newHiddenIds.has(c.id)
          if (oh !== nh)
            detail({
              bot,
              kind: '会话显示',
              label: c.title,
              before: oh ? '隐藏' : '显示',
              after: nh ? '隐藏' : '恢复至 ' + after
            })
          const oi = oldIcons.get(c.id) ?? '无',
            ni = newIcons.get(c.id) ?? '无'
          if (oi !== ni)
            detail({
              bot,
              kind: '会话图标',
              label: c.title,
              before: iconLabel(oi),
              after: iconLabel(ni)
            })
          const om = oldMeta.get(c.id),
            nm = newMeta.get(c.id)
          if (om?.alias !== nm?.alias)
            detail({
              bot,
              kind: '会话别名',
              label: c.title,
              before: om?.alias ?? c.title,
              after: nm?.alias ?? c.title
            })
          if (om?.color !== nm?.color)
            detail({
              bot,
              kind: '会话颜色',
              label: c.title,
              before: om?.color ?? '跟随分组',
              after: nm?.color ?? '跟随分组'
            })
          if (Boolean(om?.pinned) !== Boolean(nm?.pinned))
            detail({
              bot,
              kind: '会话置顶',
              label: c.title,
              before: om?.pinned ? '置顶' : '普通',
              after: nm?.pinned ? '置顶' : '普通'
            })
        }
        if (
          JSON.stringify(old.groups.map((g) => g.id)) !== JSON.stringify(s.groups.map((g) => g.id))
        )
          detail({
            bot,
            kind: '顺序',
            label: '分组顺序',
            before: old.groups.map((g) => g.name).join('、'),
            after: s.groups.map((g) => g.name).join('、')
          })
        if (JSON.stringify(old.order) !== JSON.stringify(s.order)) {
          const titles = new Map(cs.map((c) => [c.id, c.title]))
          detail({
            bot,
            kind: '顺序',
            label: '会话手动排序',
            before: old.order
              .map((i) => titles.get(i))
              .filter(Boolean)
              .join('、'),
            after: s.order
              .map((i) => titles.get(i))
              .filter(Boolean)
              .join('、')
          })
        }
        if (old.unfolded !== s.unfolded)
          detail({
            bot,
            kind: '展开',
            label: '未分组',
            before: old.unfolded ? '展开' : '折叠',
            after: s.unfolded ? '展开' : '折叠'
          })
      }
      groups += s.groups.length
      links += s.links.length
      hidden += s.hidden.length
      result.push({ bot: e.bot, state: s })
    }
    for (const k of Object.keys(defaults) as (keyof Prefs)[])
      if (k === 'avatar') {
        for (const state of AVATAR_KEYS)
          if (r.prefs.avatar[state] !== p.avatar[state])
            detail({
              bot: '全局',
              kind: '设置',
              label: 'avatar.' + state,
              before: r.prefs.avatar[state] ? '原自定义图片' : '默认形象',
              after: p.avatar[state] ? '新自定义图片' : '默认形象'
            })
      } else if (!samePref(r.prefs[k], p[k]))
        detail({ bot: '全局', kind: '设置', label: k, before: r.prefs[k], after: p[k] })
    for (let n = 1; n <= 9; n++) {
      const before = r.slots.find((s) => s.slot === n),
        after = slots.find((s) => s.slot === n)
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        const label = (s: Slot | undefined) => {
          if (!s) return '未绑定'
          const b = directory.botNames().get(s.bot)
          const c = members.get(s.bot)?.find((x) => x.id === s.chat)
          return (b || '未知 Bot') + ' / ' + (c?.title || '未匹配会话（保留不可用编号）')
        }
        detail({
          bot: '全局',
          kind: '编号',
          label: '编号 ' + n,
          before: label(before),
          after: label(after)
        })
      }
    }
    return {
      config: { preferences: p, bots: result, slots, inheritedMetaBots },
      summary: {
        bots: result.length,
        groups,
        links,
        hidden,
        oldGroups,
        oldLinks,
        oldHidden,
        changedBots,
        settings: (Object.keys(defaults) as (keyof Prefs)[]).some(
          (k) => !samePref(r.prefs[k], p[k])
        ),
        details,
        detailCount
      },
      rev: r.rev
    }
  }
  return {
    async exportConfig() {
      return serialize(async () => {
        const r = await root()
        const data = []
        let skippedReferences = 0,
          skippedBots = 0
        for (const bot of directory.botNames().keys()) {
          let s: State
          try {
            s = await getState(r, bot)
          } catch {
            skippedBots++
            continue
          }
          const chats = await rows(bot),
            live = new Set(chats.filter((c) => !c.home).map((c) => c.id)),
            filter = <T>(a: T[], id: (v: T) => string, allowed = live) => {
              const b = a.filter((x) => allowed.has(id(x)))
              skippedReferences += a.length - b.length
              return b
            }
          data.push({
            bot,
            state: {
              ...s,
              links: filter(s.links, (l) => l.chat),
              hidden: filter(s.hidden, (x) => x),
              order: filter(s.order, (x) => x),
              icons: filter(s.icons, (x) => x.chat),
              chatMeta: filter(s.chatMeta, (x) => x.chat, ordinaryChatIds(chats))
            }
          })
        }
        return {
          format: 'orca-session-groups',
          version: 1,
          preferences: r.prefs,
          bots: data,
          slots: r.slots,
          skippedReferences,
          skippedBots
        }
      })
    },
    async previewImport(p: Obj) {
      return serialize(async () => {
        store.importDraft = null
        const x = await readImport(p.text)
        const r = await root()
        await checkIconBudget(
          {
            ...r,
            prefs: x.config.preferences,
            slots: x.config.slots,
            states: [
              ...r.states.filter((s) => !x.config.bots.some((b: any) => b.bot === s.bot)),
              ...x.config.bots
            ]
          },
          r
        )
        store.importDraft = { token: randomUUID(), rev: x.rev, config: x.config }
        return { token: store.importDraft.token, ...x.summary }
      })
    },
    async applyImport(p: Obj) {
      return serialize(async () => {
        const d = store.importDraft
        if (!d || p.token !== d.token) bad('请先预览导入内容')
        const r = await root()
        if (r.rev !== d.rev) {
          store.importDraft = null
          bad('配置已变化，请重新预览')
        }
        const inheritedMetaBots = new Set(d.config.inheritedMetaBots)
        for (const x of d.config.bots) {
          const cs = await rows(x.bot),
            allowed = new Set(cs.filter((c) => !c.home).map((c) => c.id))
          for (const id of [
            ...x.state.links.map((l) => l.chat),
            ...x.state.hidden,
            ...x.state.order,
            ...x.state.icons.map((i) => i.chat)
          ])
            if (!allowed.has(id)) {
              store.importDraft = null
              bad('会话列表已变化，请重新预览')
            }
          if (!inheritedMetaBots.has(x.bot) && x.state.chatMeta.length) {
            const ordinary = ordinaryChatIds(cs)
            if (x.state.chatMeta.some((m: any) => !ordinary.has(m.chat))) {
              store.importDraft = null
              bad('会话列表已变化，请重新预览')
            }
          }
          const old = await getState(r, x.bot)
          writeState(r, x.bot, { ...x.state, rev: old.rev + 1 })
        }
        r.prefs = d.config.preferences
        r.slots = d.config.slots
        await commit(r)
        return { ok: true }
      })
    }
  }
}
