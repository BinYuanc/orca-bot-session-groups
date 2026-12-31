import type { Slot } from '../shared/configuration-types.ts'
import { bad, arg, exact, uniq } from '../shared/value-validation.ts'

const slotKey = (s: Slot) => JSON.stringify([s.bot, s.chat])
export function validSlots(v: any): Slot[] {
  if (v === undefined) return []
  if (
    !Array.isArray(v) ||
    v.length > 9 ||
    !v.every(
      (x) =>
        exact(x, ['slot', 'bot', 'chat']) &&
        Number.isInteger(x.slot) &&
        x.slot >= 1 &&
        x.slot <= 9 &&
        arg(x.bot) &&
        arg(x.chat)
    ) ||
    !uniq(v.map((x) => x.slot)) ||
    !uniq(v.map(slotKey))
  )
    bad('编号配置重复或无效')
  return v.map((x) => ({ slot: x.slot, bot: x.bot, chat: x.chat })).sort((a, b) => a.slot - b.slot)
}
