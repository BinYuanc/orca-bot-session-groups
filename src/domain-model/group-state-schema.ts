import type { Group, State } from '../shared/configuration-types.ts'
import { bad, arg, isObj, exact, uniq, strings } from '../shared/value-validation.ts'
import { colorValid, colorOf, iconValid } from './appearance-assets.ts'

export const nameOf = (v: any) => {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > 60 || /[\x00-\x1f]/.test(v))
    bad('组名须为 1 至 60 个字符')
  return v.trim()
}
export const partition = (groups: Group[]): Group[] => [
  ...groups.filter((g) => g.pinned === true),
  ...groups.filter((g) => g.pinned !== true)
]
const blank = (): State => ({
  rev: 0,
  groups: [],
  links: [],
  unfolded: true,
  hidden: [],
  order: [],
  icons: []
})
export function stateOf(raw: any, strict = false): State {
  if (raw == null && !strict) return blank()
  if (
    !isObj(raw) ||
    !Number.isSafeInteger(raw.rev) ||
    raw.rev < 0 ||
    !Array.isArray(raw.groups) ||
    raw.groups.length > 1000 ||
    !Array.isArray(raw.links) ||
    raw.links.length > 15000 ||
    typeof raw.unfolded !== 'boolean'
  )
    bad('分组记录异常，未覆盖原记录')
  if (strict && !exact(raw, ['rev', 'groups', 'links', 'unfolded', 'hidden', 'order', 'icons']))
    bad('分组配置含未知字段')
  const groups = partition(
    raw.groups.map((g: any) => {
      if (
        !exact(g, ['id', 'name', 'fold', 'color', 'icon', 'pinned', 'sort']) ||
        !arg(g.id) ||
        typeof g.fold !== 'boolean' ||
        (g.color !== undefined && !colorValid(g.color)) ||
        (g.icon !== undefined && g.icon !== '' && !iconValid(g.icon)) ||
        (g.pinned !== undefined && typeof g.pinned !== 'boolean') ||
        (g.sort !== undefined && !['recent', 'name', 'manual'].includes(g.sort))
      )
        bad('分组样式或 ID 无效')
      const name = nameOf(g.name)
      if (name === '未分组') bad('分组名不能使用未分组')
      return {
        id: g.id,
        name,
        fold: g.fold,
        ...(g.color !== undefined ? { color: colorOf(g.color) } : {}),
        ...(g.icon !== undefined ? { icon: g.icon } : {}),
        ...(g.pinned !== undefined ? { pinned: g.pinned } : {}),
        ...(g.sort !== undefined ? { sort: g.sort } : {})
      }
    })
  )
  if (!uniq(groups.map((g) => g.id)) || !uniq(groups.map((g) => g.name.toLocaleLowerCase())))
    bad('重复分组名称或 ID')
  const ids = new Set(groups.map((g) => g.id)),
    links = raw.links.map((l: any) => {
      if (!exact(l, ['chat', 'group']) || !arg(l.chat) || !ids.has(l.group))
        bad('无效或孤立的分组关联')
      return { chat: l.chat, group: l.group }
    })
  if (!uniq(links.map((l) => l.chat))) bad('重复会话关联')
  const rawIcons = raw.icons ?? []
  if (
    !Array.isArray(rawIcons) ||
    rawIcons.length > 15000 ||
    !rawIcons.every((x) => exact(x, ['chat', 'icon']) && arg(x.chat) && iconValid(x.icon)) ||
    !uniq(rawIcons.map((x) => x.chat))
  )
    bad('会话图标记录无效或重复')
  return {
    rev: raw.rev,
    groups,
    links,
    unfolded: raw.unfolded,
    hidden: strings(raw.hidden ?? [], '隐藏会话'),
    order: strings(raw.order ?? [], '排序'),
    icons: rawIcons.map((x) => ({ chat: x.chat, icon: x.icon }))
  }
}
