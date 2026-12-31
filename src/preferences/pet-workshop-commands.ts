import { randomUUID } from 'node:crypto'
import type { Obj } from '../shared/configuration-types.ts'
import {
  type ValidatedPet,
  parseCustomPet,
  PET_CUSTOM_PACK_BYTES,
  PET_CUSTOM_TOTAL_BYTES,
  PET_FRAME_BYTES,
  PET_FRAME_DIMENSION,
  PET_IMPORT_CHARS,
  PET_MAX_CUSTOM_PACKS,
  PET_MAX_FRAMES
} from '../domain-model/pet-pack-schema.ts'
import { panelPetPack, petMeta } from '../storage/pet-library-store.ts'
import type { PluginStateStore } from '../storage/plugin-state-store.ts'

const limits = {
  maxPacks: PET_MAX_CUSTOM_PACKS,
  maxPackBytes: PET_CUSTOM_PACK_BYTES,
  maxTotalBytes: PET_CUSTOM_TOTAL_BYTES,
  maxFrameBytes: PET_FRAME_BYTES,
  maxFrames: PET_MAX_FRAMES,
  maxDimension: PET_FRAME_DIMENSION,
  maxImportChars: PET_IMPORT_CHARS
}
const fail = (message: string): never => {
  throw Error(message)
}
const DRAFT_TTL = 10 * 60 * 1000
function request(p: Obj, key?: string) {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    Object.keys(p).length !== (key ? 1 : 0) ||
    (key && !Object.hasOwn(p, key))
  )
    fail('Invalid pet workshop request')
}
export function createPetWorkshopCommands(store: PluginStateStore) {
  const { serialize, root, petLibrary } = store
  let draft: { token: string; revision: number; expiresAt: number; pet: ValidatedPet } | null = null
  async function entry(id: unknown) {
    const found = (await petLibrary.load()).items.find((x) => x.pack.id === id)
    if (!found) fail('Custom pet not installed')
    return found
  }
  return {
    async petWorkshopList(p: Obj = {}) {
      request(p)
      const catalog = await petLibrary.load()
      return { items: catalog.items.map(petMeta), limits: { ...limits } }
    },
    async petWorkshopGet(p: Obj) {
      request(p, 'id')
      return panelPetPack((await entry(p.id)).pack)
    },
    async petWorkshopPreviewImport(p: Obj) {
      return serialize(async () => {
        request(p, 'text')
        draft = null
        const pet = parseCustomPet(p.text),
          catalog = await petLibrary.load()
        if (catalog.items.some((x) => x.pack.id === pet.pack.id))
          fail('Pet ID already exists; remove it before importing')
        if (catalog.items.length >= PET_MAX_CUSTOM_PACKS)
          fail('Custom pet library is full (3 packs)')
        if (catalog.items.reduce((sum, x) => sum + x.bytes, pet.bytes) > PET_CUSTOM_TOTAL_BYTES)
          fail('Custom pet library exceeds 1.5 MiB of images')
        draft = {
          token: randomUUID(),
          revision: catalog.revision,
          expiresAt: Date.now() + DRAFT_TTL,
          pet
        }
        return { token: draft.token, meta: petMeta(pet), pack: panelPetPack(pet.pack) }
      })
    },
    async petWorkshopApplyImport(p: Obj) {
      return serialize(async () => {
        request(p, 'token')
        const candidate = draft
        if (!candidate || candidate.token !== p.token || candidate.expiresAt < Date.now())
          fail('Pet preview expired; preview again')
        draft = null
        const catalog = await petLibrary.load()
        if (
          catalog.revision !== candidate.revision ||
          catalog.items.some((x) => x.pack.id === candidate.pet.pack.id)
        )
          fail('Pet library changed; preview again')
        await petLibrary.replace(catalog.revision, [...catalog.items, candidate.pet])
        store.importDraft = null
        return { ok: true, id: candidate.pet.pack.id, meta: petMeta(candidate.pet) }
      })
    },
    async petWorkshopRemove(p: Obj) {
      return serialize(async () => {
        request(p, 'id')
        const installed = await entry(p.id)
        if ((await root()).prefs.selectedPetId === installed.pack.id)
          fail('Switch to another pet before removing the selected pet')
        const catalog = await petLibrary.load()
        await petLibrary.replace(
          catalog.revision,
          catalog.items.filter((x) => x.pack.id !== installed.pack.id)
        )
        draft = null
        store.importDraft = null
        return { ok: true, id: installed.pack.id }
      })
    },
    async petWorkshopExport(p: Obj) {
      request(p, 'id')
      return { text: JSON.stringify((await entry(p.id)).pack) }
    }
  }
}
