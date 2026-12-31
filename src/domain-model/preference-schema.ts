import { defaults, type Prefs } from '../shared/configuration-types.ts'
import { bad, exact, isObj } from '../shared/value-validation.ts'
import { iconPrefix, pngIcon } from './appearance-assets.ts'

export function aboutText(v: any): string {
  if (typeof v !== 'string' || !v.trim() || [...v.trim()].length > 18 || /[\x00-\x1f\x7f]/.test(v))
    bad('关于文字须为 1–18 个字符')
  return v.trim()
}
export const AVATAR_KEYS = ['default', 'busy', 'waiting', 'sleep'] as const
export function avatarOf(v: any): Prefs['avatar'] {
  if (
    !exact(v, [...AVATAR_KEYS]) ||
    AVATAR_KEYS.some(
      (k) =>
        !Object.prototype.hasOwnProperty.call(v, k) ||
        typeof v[k] !== 'string' ||
        (v[k] !== '' && (!v[k].startsWith(iconPrefix) || !pngIcon(v[k])))
    )
  )
    bad('自定义形象格式无效')
  return Object.fromEntries(AVATAR_KEYS.map((k) => [k, v[k]])) as Prefs['avatar']
}
export const samePref = (a: any, b: any) =>
  isObj(a) && isObj(b) ? JSON.stringify(a) === JSON.stringify(b) : a === b
export function prefs(p: any): Prefs {
  if (
    !exact(p, Object.keys(defaults)) ||
    Object.keys(defaults)
      .filter((k) => k !== 'aboutText' && k !== 'theme' && k !== 'scene' && k !== 'avatar')
      .some((k) => !Object.prototype.hasOwnProperty.call(p, k)) ||
    !['showTime', 'showCount', 'rememberFold'].every((k) => typeof p[k] === 'boolean') ||
    !['compact', 'comfortable'].includes(p.density) ||
    !['recent', 'manual'].includes(p.chatSort) ||
    !['recent', 'manual'].includes(p.groupSort) ||
    (Object.prototype.hasOwnProperty.call(p, 'theme') &&
      !['system', 'light', 'dark'].includes(p.theme)) ||
    (Object.prototype.hasOwnProperty.call(p, 'scene') &&
      !['auto', 'sunrise', 'day', 'dusk', 'night'].includes(p.scene))
  )
    bad('设置格式无效')
  return {
    ...p,
    aboutText: aboutText(p.aboutText === undefined ? defaults.aboutText : p.aboutText),
    theme: p.theme ?? defaults.theme,
    scene: p.scene ?? defaults.scene,
    avatar: avatarOf(Object.prototype.hasOwnProperty.call(p, 'avatar') ? p.avatar : defaults.avatar)
  }
}
