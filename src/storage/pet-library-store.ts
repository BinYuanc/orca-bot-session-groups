import {
  type ValidatedPet,
  type PetPack,
  validatePetPack,
  normalizeCustomId,
  petFrameFromDataUri,
  PET_CUSTOM_PACK_BYTES,
  PET_CUSTOM_TOTAL_BYTES,
  PET_MAX_CUSTOM_PACKS
} from '../domain-model/pet-pack-schema.ts'
import type { StoragePort } from '../shared/storage-port.ts'

export const PET_LIBRARY_KEY = 'local.groups.pets.v1'
type Catalog = { revision: number; items: ValidatedPet[] }
const fail = (message: string): never => {
  throw Error(message)
}
export function petMeta({ pack, bytes }: ValidatedPet) {
  return {
    id: pack.id,
    displayName: pack.displayName,
    preview: pack.frames[pack.preview],
    frameCount: Object.keys(pack.frames).length,
    animationNames: Object.keys(pack.animations),
    bytes
  }
}
export function panelPetPack(pack: PetPack) {
  const { schemaVersion, ...rest } = structuredClone(pack)
  return rest
}
function checkBudget(items: ValidatedPet[]) {
  if (items.length > PET_MAX_CUSTOM_PACKS) fail('Custom pet library is full (3 packs)')
  if (items.reduce((sum, x) => sum + x.bytes, 0) > PET_CUSTOM_TOTAL_BYTES)
    fail('Custom pet library exceeds 1.5 MiB of images')
  if (new Set(items.map((x) => x.pack.id)).size !== items.length) fail('Duplicate custom pet ID')
}
/** Lazy per-worker cache. The ordinary built-in pet path never calls load().
 *  Store the entire bounded catalog in one separate own-storage key; writes use the root serial queue. */
export function createPetLibraryStore(storage: StoragePort) {
  let cached: Catalog | undefined, inflight: Promise<Catalog> | undefined
  async function load(): Promise<Catalog> {
    if (cached) return cached
    if (!inflight) {
      inflight = (async () => {
        const raw = await storage.get(PET_LIBRARY_KEY)
        if (raw == null) return { revision: 0, items: [] }
        if (
          typeof raw !== 'object' ||
          Array.isArray(raw) ||
          Object.keys(raw).length !== 2 ||
          !Number.isSafeInteger(raw.revision) ||
          raw.revision < 0 ||
          !Array.isArray(raw.items) ||
          raw.items.length > PET_MAX_CUSTOM_PACKS
        )
          fail('Stored custom pet library is invalid')
        const items = raw.items.map((pack: any) => {
          if (!pack || typeof pack.id !== 'string' || normalizeCustomId(pack.id) !== pack.id)
            fail('Stored custom pet ID is invalid')
          return validatePetPack(pack, petFrameFromDataUri, PET_CUSTOM_PACK_BYTES)
        })
        checkBudget(items)
        return { revision: raw.revision, items }
      })()
        .then((result) => {
          cached = result
          return result
        })
        .finally(() => {
          inflight = undefined
        })
    }
    return inflight
  }
  async function replace(expected: number, items: ValidatedPet[]) {
    const current = await load()
    if (current.revision !== expected) fail('Pet library changed; preview again')
    checkBudget(items)
    if (!Number.isSafeInteger(current.revision + 1)) fail('Pet library revision exhausted')
    const next = { revision: current.revision + 1, items }
    await storage.set(PET_LIBRARY_KEY, { revision: next.revision, items: items.map((x) => x.pack) })
    cached = next
    return next
  }
  async function has(id: string) {
    return (await load()).items.some((x) => x.pack.id === id)
  }
  return { load, replace, has }
}
