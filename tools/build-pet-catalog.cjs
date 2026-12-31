// Data-only built-in pet packs. Same schema/bitmap validator as runtime custom packs.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const {
  validatePetPack,
  petFrameFromBytes,
  petName,
  PET_BUILTIN_PACK_BYTES
} = require('../src/domain-model/pet-pack-schema.ts')
const MAX_CATALOG_BYTES = 3 * 1024 * 1024
const fail = (message) => {
  throw Error('Pet pack: ' + message)
}
function frameFile(dir, file) {
  if (typeof file !== 'string' || !/^[a-z0-9][a-z0-9-]{0,60}\.(webp|png)$/.test(file))
    fail('invalid image filename ' + file)
  const target = path.join(dir, file),
    st = fs.lstatSync(target)
  if (!st.isFile() || st.isSymbolicLink()) fail('image must be a regular local file')
  return petFrameFromBytes(
    fs.readFileSync(target),
    file.endsWith('.png') ? 'image/png' : 'image/webp'
  )
}
function buildPetCatalog(root) {
  const parent = path.join(root, 'design-assets', 'pets')
  if (!fs.existsSync(parent)) return { packs: [], ids: ['classic'] }
  const packs = []
  let catalogBytes = 0
  for (const entry of fs
    .readdirSync(parent, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    if (
      !entry.isDirectory() ||
      !petName(entry.name) ||
      entry.name === 'classic' ||
      entry.name.startsWith('custom-')
    )
      fail('invalid pet directory ' + entry.name)
    const dir = path.join(parent, entry.name),
      manifestFile = path.join(dir, 'pet.json'),
      st = fs.lstatSync(manifestFile)
    if (!st.isFile() || st.isSymbolicLink() || st.size > 32000) fail('invalid manifest')
    const m = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
    if (m?.id !== entry.name) fail('invalid manifest ' + entry.name)
    const { pack, bytes } = validatePetPack(
      m,
      (file) => frameFile(dir, file),
      PET_BUILTIN_PACK_BYTES
    )
    catalogBytes += bytes
    if (catalogBytes > MAX_CATALOG_BYTES) fail('catalog image budget exceeded')
    const { schemaVersion, ...view } = pack
    packs.push(view)
  }
  if (packs.length > 12) fail('too many built-in packs')
  return { packs, ids: ['classic', ...packs.map((p) => p.id)] }
}
function renderRegistry(catalog) {
  return Buffer.from(
    '// Generated from design-assets/pets by tools/build-panel.cjs. Do not hand edit.\nexport const builtInPetIds: readonly string[] = Object.freeze(' +
      JSON.stringify(catalog.ids) +
      ');\n',
    'utf8'
  )
}
module.exports = { buildPetCatalog, renderRegistry }
