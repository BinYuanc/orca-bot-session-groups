import { defaults, type Obj, type Root, type State } from '../shared/configuration-types.ts'
import { arg, bad, exact, uniq } from '../shared/value-validation.ts'
import { prefs } from '../domain-model/preference-schema.ts'
import { validSlots } from '../domain-model/numbered-slot-schema.ts'
import { stateOf } from '../domain-model/group-state-schema.ts'
import { assertIconBudget } from '../domain-model/appearance-assets.ts'
import { createPetLibraryStore } from './pet-library-store.ts'
import type { StoragePort } from '../shared/storage-port.ts'
export type { StoragePort } from '../shared/storage-port.ts'

const sk = (id: string) => 'local.groups.v1.' + encodeURIComponent(id)
const ROOT = 'local.groups.v2'
type ImportDraft = { token: string; rev: number; config: Obj } | null

/** One serial writer per worker instance; every committed revision invalidates pending imports. */
export function createPluginStateStore(
  storage: StoragePort,
  getBotNames: () => Map<string, string>
) {
  let pending: Promise<any> = Promise.resolve(),
    draft: ImportDraft = null
  let queueVersion = 0
  const serialize = <T>(f: () => Promise<T>) => {
    queueVersion++
    const p = pending.then(f)
    pending = p.catch(() => {})
    return p
  }
  const petLibrary = createPetLibraryStore(storage)
  const normalizePreferences = async (value: any) => {
    const id = value?.selectedPetId
    if (typeof id === 'string' && id.startsWith('custom-')) {
      if (!(await petLibrary.has(id))) bad('Custom pet not installed; import it first')
      return prefs(value, id)
    }
    return prefs(value)
  }
  const root = async (): Promise<Root> => {
    const x = await storage.get(ROOT)
    if (x == null) return { rev: 0, prefs: { ...defaults }, states: [], slots: [] }
    if (
      !exact(x, ['rev', 'prefs', 'states', 'slots']) ||
      !Number.isSafeInteger(x.rev) ||
      x.rev < 0 ||
      !Array.isArray(x.states) ||
      !uniq(x.states.map((v: any) => v.bot))
    )
      bad('插件配置异常，未覆盖')
    return {
      rev: x.rev,
      prefs: await normalizePreferences(x.prefs),
      slots: validSlots(x.slots),
      states: x.states.map((v: any) => {
        if (!arg(v.bot)) bad('Bot ID 无效')
        return { bot: v.bot, state: v.state }
      })
    }
  }
  const getState = async (r: Root, bot: string) => {
    const entry = r.states.find((x) => x.bot === bot)
    if (entry) {
      if (entry.state == null) bad('该 Bot 的分组记录异常，未覆盖原记录')
      return stateOf(entry.state)
    }
    return stateOf(await storage.get(sk(bot)))
  }
  const writeState = (r: Root, bot: string, s: State) => {
    const checked = stateOf(s, true)
    r.states = r.states.filter((x) => x.bot !== bot)
    r.states.push({ bot, state: checked })
  }
  const completeBudgetRoot = async (r: Root) => {
    const list = [...r.states]
    for (const bot of getBotNames().keys())
      if (!list.some((x) => x.bot === bot)) {
        try {
          list.push({ bot, state: await getState(r, bot) })
        } catch {}
      }
    return { ...r, states: list }
  }
  const checkIconBudget = async (next: Root, prior: Root) => {
    assertIconBudget(await completeBudgetRoot(next), await completeBudgetRoot(prior))
  }
  const commit = async (r: Root, guard?: () => void) => {
    await checkIconBudget(r, await root())
    guard?.()
    r.rev++
    await storage.set(ROOT, r)
    draft = null
  }

  return {
    storage,
    petLibrary,
    normalizePreferences,
    root,
    getState,
    writeState,
    checkIconBudget,
    commit,
    serialize,
    getQueueVersion: () => queueVersion,
    get importDraft(): ImportDraft {
      return draft
    },
    set importDraft(value: ImportDraft) {
      draft = value
    }
  }
}
export type PluginStateStore = ReturnType<typeof createPluginStateStore>
