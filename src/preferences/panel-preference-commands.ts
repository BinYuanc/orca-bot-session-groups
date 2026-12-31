import { defaults, type Prefs, type Obj } from '../shared/configuration-types.ts'
import { bad } from '../shared/value-validation.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'
import { samePref } from '../domain-model/preference-schema.ts'

export function createPreferenceCommands(store: PluginStateStore) {
  const { serialize, root, commit, normalizePreferences } = store
  return {
    async settings() {
      const r = await root()
      return r.prefs
    },
    async saveSettings(p: Obj) {
      return serialize(async () => {
        const r = await root(),
          desired = await normalizePreferences(p.preferences),
          base = await normalizePreferences(p.basePreferences)
        if (!Object.prototype.hasOwnProperty.call(p.preferences, 'theme'))
          desired.theme = base.theme
        if (!Object.prototype.hasOwnProperty.call(p.preferences, 'scene'))
          desired.scene = base.scene
        if (!Object.prototype.hasOwnProperty.call(p.preferences, 'avatar'))
          desired.avatar = base.avatar
        if (!Object.hasOwn(p.preferences, 'selectedPetId')) desired.selectedPetId = base.selectedPetId
        if (!Object.hasOwn(p.preferences, 'flow')) desired.flow = base.flow
        if (!Object.hasOwn(p.preferences, 'runningIconMotion')) desired.runningIconMotion = base.runningIconMotion
        for (const k of Object.keys(defaults) as (keyof Prefs)[])
          if (
            !samePref(desired[k], base[k]) &&
            !samePref(r.prefs[k], base[k]) &&
            !samePref(r.prefs[k], desired[k])
          )
            bad('设置已在别处变更，请重新打开设置后重试')
        const changed = Object.keys(defaults).filter(
          (k) => !samePref(desired[k as keyof Prefs], base[k as keyof Prefs])
        )
        if (changed.length) {
          r.prefs = await normalizePreferences({
            ...r.prefs,
            ...Object.fromEntries(changed.map((k) => [k, desired[k as keyof Prefs]]))
          })
          await commit(r)
        }
        return r.prefs
      })
    }
  }
}
