import { inflateSync } from 'node:zlib'
import type { Obj, Root, Prefs } from '../shared/configuration-types.ts'
import { bad } from '../shared/value-validation.ts'

const COLORS = ['auto', 'none', 'gray', '0', '1', '2', '3', '4', '5']
export const colorValid = (v: any): v is string =>
  typeof v === 'string' && (COLORS.includes(v) || /^#[0-9a-fA-F]{6}$/.test(v))
export const colorOf = (v: string) => (v.startsWith('#') ? v.toUpperCase() : v)
const ICONS = ['folder', 'chat', 'briefcase', 'chart', 'book', 'star', 'cube', 'code', 'layers']
export const iconPrefix = 'data:image/png;base64,'
const ICON_MAX_BYTES = 24 * 1024,
  ICON_QUOTA = 256 * 1024
const crcTable = Array.from({ length: 256 }, (_, i) => {
  let c = i
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function pngCrc(buf: Buffer) {
  let c = 0xffffffff
  for (const v of buf) c = crcTable[(c ^ v) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
export function pngIcon(v: string) {
  try {
    const s = v.slice(iconPrefix.length)
    if (
      !s ||
      s.length > Math.ceil(ICON_MAX_BYTES / 3) * 4 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s)
    )
      return false
    const b = Buffer.from(s, 'base64')
    if (
      b.length > ICON_MAX_BYTES ||
      b.toString('base64') !== s ||
      !b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      return false
    let pos = 8,
      channels = 0,
      ended = false
    const data: Buffer[] = []
    while (pos + 12 <= b.length) {
      const n = b.readUInt32BE(pos),
        end = pos + 12 + n
      if (end > b.length) return false
      const t = b.toString('ascii', pos + 4, pos + 8),
        x = b.subarray(pos + 8, pos + 8 + n)
      if (pngCrc(b.subarray(pos + 4, pos + 8 + n)) !== b.readUInt32BE(pos + 8 + n)) return false
      if (pos === 8) {
        if (
          t !== 'IHDR' ||
          n !== 13 ||
          x.readUInt32BE(0) !== 64 ||
          x.readUInt32BE(4) !== 64 ||
          x[8] !== 8 ||
          ![2, 6].includes(x[9]) ||
          x[10] !== 0 ||
          x[11] !== 0 ||
          x[12] !== 0
        )
          return false
        channels = x[9] === 6 ? 4 : 3
      } else if (t === 'IDAT') {
        data.push(x)
      } else if (t === 'IEND') {
        if (n !== 0 || end !== b.length || !data.length) return false
        ended = true
        break
      } else if (
        !['sRGB', 'pHYs', 'gAMA', 'cHRM'].includes(t) ||
        data.length ||
        !({ sRGB: 1, pHYs: 9, gAMA: 4, cHRM: 32 } as Obj)[t] ||
        n !== ({ sRGB: 1, pHYs: 9, gAMA: 4, cHRM: 32 } as Obj)[t]
      )
        return false
      pos = end
    }
    if (!ended) return false
    const stride = 64 * channels + 1,
      len = 64 * stride,
      decoded = inflateSync(Buffer.concat(data), { maxOutputLength: len })
    return (
      decoded.length === len &&
      Array.from({ length: 64 }, (_, i) => decoded[i * stride]).every((x) => x <= 4)
    )
  } catch {
    return false
  }
}
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export function iconValid(v: any): v is string {
  if (typeof v !== 'string') return false
  if (ICONS.includes(v)) return true
  if (v.startsWith(iconPrefix)) return pngIcon(v)
  if (!v.startsWith('emoji:')) return false
  const e = v.slice(6)
  if (!e || [...e].length > 32 || [...segmenter.segment(e)].length !== 1) return false
  return (
    /^\p{Regional_Indicator}{2}$/u.test(e) ||
    /^[#*0-9]\uFE0F?\u20E3$/u.test(e) ||
    /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\uFE0E\u200D\u{E0020}-\u{E007F}]*$/u.test(
      e
    )
  )
}
export const iconLabel = (v: any) =>
  v === ''
    ? '无图标'
    : typeof v === 'string' && v.startsWith(iconPrefix)
      ? '自定义图片'
      : typeof v === 'string' && v.startsWith('emoji:')
        ? v.slice(6)
        : v
function iconBytes(states: any[]) {
  let total = 0
  for (const e of states)
    for (const rows of [e?.state?.groups, e?.state?.icons])
      if (Array.isArray(rows))
        for (const row of rows)
          if (
            typeof row?.icon === 'string' &&
            (row.icon.startsWith(iconPrefix) || row.icon.startsWith('emoji:'))
          )
            total += Buffer.byteLength(row.icon, 'utf8')
  return total
}
const exportBudget = (r: Root) => {
  const text = JSON.stringify(
    {
      format: 'orca-session-groups',
      version: 1,
      preferences: r.prefs,
      bots: r.states,
      slots: r.slots,
      skippedReferences: 9007199254740991,
      skippedBots: 9007199254740991
    },
    null,
    2
  )
  return { chars: text.length, bytes: Buffer.byteLength(text, 'utf8') }
}
const avatarBytes = (p: Prefs) =>
  Object.values(p.avatar ?? {}).reduce((sum, v) => sum + Buffer.byteLength(v, 'utf8'), 0)
export function assertIconBudget(next: Root, prior: Root) {
  const n = iconBytes(next.states) + avatarBytes(next.prefs),
    p = iconBytes(prior.states) + avatarBytes(prior.prefs)
  if (!n) return
  if (n > ICON_QUOTA && n > p) bad('自定义图标总容量超过 256 KiB，请减少图片或图标。')
  const a = exportBudget(next),
    b = exportBudget(prior)
  if (
    (a.chars > 500000 && (!p || n > p || a.chars > b.chars)) ||
    (a.bytes > 1000000 && (!p || n > p || a.bytes > b.bytes))
  )
    bad('含自定义图标的完整配置超过导入导出容量限制，请减少图片或配置。')
}
