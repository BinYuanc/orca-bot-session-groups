export const bad = (s: string): never => {
  throw new Error(s)
}
export const arg = (v: any): v is string =>
  typeof v === 'string' &&
  v.length > 0 &&
  v.length <= 512 &&
  !v.startsWith('-') &&
  !/[\x00-\x1f]/.test(v)
export const isObj = (x: any) => x !== null && typeof x === 'object' && !Array.isArray(x)
export const exact = (x: any, keys: string[]) =>
  isObj(x) && Object.keys(x).every((k) => keys.includes(k))
export const uniq = (a: any[]) => new Set(a).size === a.length
export function strings(v: any, label: string): string[] {
  if (!Array.isArray(v) || v.length > 15000 || !v.every(arg) || !uniq(v))
    bad(label + '包含无效或重复 ID')
  return [...v]
}
