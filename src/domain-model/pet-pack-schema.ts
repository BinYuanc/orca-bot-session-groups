import { inflateSync } from 'node:zlib'

export const PET_FRAME_BYTES = 150 * 1024
export const PET_FRAME_DIMENSION = 512
export const PET_MAX_FRAMES = 96
export const PET_BUILTIN_PACK_BYTES = 1024 * 1024
export const PET_CUSTOM_PACK_BYTES = 512 * 1024
export const PET_CUSTOM_TOTAL_BYTES = 1536 * 1024
export const PET_MAX_CUSTOM_PACKS = 3
export const PET_IMPORT_CHARS = 900000
const directions = [
  'center',
  'up',
  'upRight',
  'right',
  'downRight',
  'down',
  'downLeft',
  'left',
  'upLeft'
]
const moods = ['idle', 'busy', 'waiting', 'sleep']
const object = (x: any): x is Record<string, any> =>
  x !== null && typeof x === 'object' && !Array.isArray(x)
const exact = (x: any, keys: string[]) =>
  object(x) && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k))
export const petName = (x: any): x is string =>
  typeof x === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(x)
const fail = (message: string): never => {
  throw Error('Pet pack: ' + message)
}

const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const crcTable = Array.from({ length: 256 }, (_, i) => {
  let c = i
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(b: Buffer) {
  let c = 0xffffffff
  for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function dimensions(w: number, h: number) {
  if (!w || !h || w > PET_FRAME_DIMENSION || h > PET_FRAME_DIMENSION)
    fail('invalid image dimensions')
  return { w, h }
}
function pngShape(data: Buffer) {
  if (!data.subarray(0, 8).equals(pngMagic)) fail('invalid PNG signature')
  let pos = 8,
    w = 0,
    h = 0,
    channels = 0,
    depth = 0,
    ended = false,
    hasHeader = false,
    hasData = false,
    afterData = false
  const compressed: Buffer[] = []
  while (pos + 12 <= data.length) {
    const size = data.readUInt32BE(pos),
      end = pos + 12 + size
    if (end > data.length) fail('truncated PNG chunk')
    const tag = data.toString('ascii', pos + 4, pos + 8),
      payload = data.subarray(pos + 8, pos + 8 + size)
    if (crc32(data.subarray(pos + 4, pos + 8 + size)) !== data.readUInt32BE(pos + 8 + size))
      fail('PNG CRC mismatch')
    if (!hasHeader && tag !== 'IHDR') fail('PNG must start with IHDR')
    if (['acTL', 'fcTL', 'fdAT'].includes(tag)) fail('animated PNG not allowed')
    if (tag === 'IHDR') {
      if (hasHeader || size !== 13) fail('invalid PNG header')
      ;({ w, h } = dimensions(payload.readUInt32BE(0), payload.readUInt32BE(4)))
      depth = payload[8]
      channels = payload[9] === 6 ? 4 : payload[9] === 4 ? 2 : 0
      if (!channels || depth !== 8 || payload[10] || payload[11] || payload[12])
        fail('PNG requires static 8-bit alpha, no interlace')
      hasHeader = true
    } else if (tag === 'IDAT') {
      if (afterData) fail('noncontiguous PNG data')
      compressed.push(payload)
      hasData = true
    } else if (tag === 'IEND') {
      if (size || !hasData || end !== data.length) fail('invalid PNG end')
      ended = true
      break
    } else {
      if (hasData) afterData = true
      if (/^[A-Z]/.test(tag) && tag !== 'PLTE') fail('unsupported PNG critical chunk')
    }
    pos = end
  }
  if (!hasHeader || !ended) fail('truncated PNG')
  const stride = w * channels + 1,
    expected = h * stride
  let raw: Buffer
  try {
    raw = inflateSync(Buffer.concat(compressed), { maxOutputLength: expected })
  } catch {
    return fail('invalid PNG compressed pixels')
  }
  if (raw.length !== expected) fail('invalid PNG pixel length')
  const a = Buffer.alloc(stride - 1),
    b = Buffer.alloc(stride - 1)
  let prior = a,
    cur = b,
    transparent = false,
    visible = false
  const paeth = (left: number, up: number, corner: number) => {
    const p = left + up - corner,
      dl = Math.abs(p - left),
      du = Math.abs(p - up),
      dc = Math.abs(p - corner)
    return dl <= du && dl <= dc ? left : du <= dc ? up : corner
  }
  for (let y = 0; y < h; y++) if (raw[y * stride] > 4) fail('invalid PNG filter')
  for (let y = 0; y < h && !(transparent && visible); y++) {
    const filter = raw[y * stride]
    for (let x = 0; x < stride - 1; x++) {
      const l = x >= channels ? cur[x - channels] : 0,
        u = prior[x],
        c = x >= channels ? prior[x - channels] : 0
      cur[x] =
        (raw[y * stride + x + 1] +
          (filter === 0
            ? 0
            : filter === 1
              ? l
              : filter === 2
                ? u
                : filter === 3
                  ? Math.floor((l + u) / 2)
                  : paeth(l, u, c))) &
        255
      if (x % channels === channels - 1) {
        transparent ||= cur[x] < 255
        visible ||= cur[x] > 0
      }
    }
    ;[prior, cur] = [cur, prior]
  }
  if (!transparent || !visible) fail('PNG must contain transparent and visible pixels')
  return { w, h }
}
function webpShape(data: Buffer) {
  if (
    data.length < 26 ||
    data.toString('ascii', 0, 4) !== 'RIFF' ||
    data.toString('ascii', 8, 12) !== 'WEBP' ||
    data.readUInt32LE(4) + 8 !== data.length
  )
    fail('invalid WebP container')
  let pos = 12,
    w = 0,
    h = 0,
    canvas: { w: number; h: number } | null = null,
    alpha = false,
    kind = '',
    chunkCount = 0
  while (pos + 8 <= data.length) {
    const tag = data.toString('ascii', pos, pos + 4),
      size = data.readUInt32LE(pos + 4),
      end = pos + 8 + size
    if (end + (size & 1) > data.length) fail('truncated WebP chunk')
    const p = data.subarray(pos + 8, end)
    if (++chunkCount > 64) fail('too many WebP chunks')
    if (tag === 'ANIM' || tag === 'ANMF') fail('animated WebP not allowed')
    if (tag === 'VP8X') {
      if (pos !== 12 || canvas || size !== 10 || p[0] & 2 || !(p[0] & 16))
        fail('WebP requires static alpha canvas')
      canvas = dimensions(1 + p.readUIntLE(4, 3), 1 + p.readUIntLE(7, 3))
    } else if (tag === 'ALPH') {
      if (!canvas || alpha || kind || size < 2) fail('invalid WebP alpha chunk')
      alpha = true
    } else if (tag === 'VP8L') {
      if (kind || alpha || size < 6 || p[0] !== 0x2f) fail('invalid WebP lossless frame')
      const bits = p.readUInt32LE(1)
      if (!(bits & (1 << 28)) || bits >>> 29 !== 0) fail('WebP lossless frame requires alpha')
      ;({ w, h } = dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1))
      kind = tag
    } else if (tag === 'VP8 ') {
      if (
        kind ||
        !canvas ||
        !alpha ||
        size < 11 ||
        p[0] & 1 ||
        p[3] !== 0x9d ||
        p[4] !== 1 ||
        p[5] !== 0x2a
      )
        fail('invalid WebP static alpha frame')
      ;({ w, h } = dimensions(p.readUInt16LE(6) & 0x3fff, p.readUInt16LE(8) & 0x3fff))
      kind = tag
    } else if (!['ICCP', 'EXIF', 'XMP '].includes(tag)) fail('unsupported WebP chunk')
    pos = end + (size & 1)
  }
  if (pos !== data.length || !kind || (canvas && (canvas.w !== w || canvas.h !== h)))
    fail('inconsistent WebP frame')
  return { w, h }
}
export function petFrameFromBytes(data: Buffer, mime: 'image/png' | 'image/webp') {
  if (data.length < 24 || data.length > PET_FRAME_BYTES) fail('invalid image size')
  const { w, h } = mime === 'image/png' ? pngShape(data) : webpShape(data)
  return { uri: `data:${mime};base64,${data.toString('base64')}`, bytes: data.length, w, h }
}
export function petFrameFromDataUri(value: unknown) {
  if (typeof value !== 'string' || value.length > Math.ceil(PET_FRAME_BYTES / 3) * 4 + 32)
    fail('invalid image size')
  const match = /^data:(image\/(?:webp|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) fail('only local static PNG/WebP data images allowed')
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.toString('base64') !== match[2]) fail('noncanonical image base64')
  return petFrameFromBytes(bytes, match[1] as 'image/png' | 'image/webp')
}
export type PetPack = {
  schemaVersion: 1
  id: string
  displayName: string
  preview: string
  frames: Record<string, string>
  gaze: Record<string, string>
  animations: Record<string, { frames: string[]; frameMs: number; loop: boolean }>
  clickActions: string[]
}
export type ValidatedPet = { pack: PetPack; bytes: number }
export function normalizeCustomId(id: unknown): string {
  if (!petName(id) || id === 'classic') fail('invalid pet ID')
  const result = id.startsWith('custom-') ? id : 'custom-' + id
  if (!petName(result) || !/^custom-[a-z][a-z0-9-]*$/.test(result)) fail('invalid custom pet ID')
  return result
}
export function validatePetPack(
  m: any,
  readFrame: (frame: unknown) => ReturnType<typeof petFrameFromDataUri>,
  maxBytes: number
): ValidatedPet {
  if (
    !exact(m, [
      'schemaVersion',
      'id',
      'displayName',
      'preview',
      'frames',
      'gaze',
      'animations',
      'clickActions'
    ]) ||
    m.schemaVersion !== 1 ||
    !petName(m.id) ||
    m.id === 'classic' ||
    typeof m.displayName !== 'string' ||
    ![...m.displayName.trim()].length ||
    [...m.displayName].length > 32 ||
    /[<>\u0000-\u001f\u007f]/.test(m.displayName)
  )
    fail('invalid manifest')
  if (
    !object(m.frames) ||
    !Object.keys(m.frames).length ||
    Object.keys(m.frames).length > PET_MAX_FRAMES ||
    Object.keys(m.frames).some((k) => !petName(k))
  )
    fail('invalid frames')
  const frames: Record<string, string> = {}
  let bytes = 0,
    dimension = ''
  const validatedFrames = new Map<unknown, ReturnType<typeof petFrameFromDataUri>>()
  const hasFrame = (k: any) => typeof k === 'string' && Object.hasOwn(m.frames, k)
  // Check cheap schema and references before image parsing.
  if (
    !hasFrame(m.preview) ||
    !exact(m.gaze, directions) ||
    directions.some((k) => !hasFrame(m.gaze[k]))
  )
    fail('missing preview or gaze frame')
  if (
    !object(m.animations) ||
    Object.keys(m.animations).length > 32 ||
    moods.some((k) => !Object.hasOwn(m.animations, k))
  )
    fail('missing mood animations')
  for (const [key, a] of Object.entries(m.animations))
    if (
      !petName(key) ||
      !exact(a, ['frames', 'frameMs', 'loop']) ||
      !Array.isArray(a.frames) ||
      !a.frames.length ||
      a.frames.length > 64 ||
      a.frames.some((x) => !hasFrame(x)) ||
      !Number.isInteger(a.frameMs) ||
      a.frameMs < 80 ||
      a.frameMs > 5000 ||
      typeof a.loop !== 'boolean'
    )
      fail('invalid animation ' + key)
  if (
    !Array.isArray(m.clickActions) ||
    !m.clickActions.length ||
    m.clickActions.length > 16 ||
    new Set(m.clickActions).size !== m.clickActions.length ||
    m.clickActions.some(
      (k: any) =>
        typeof k !== 'string' ||
        moods.includes(k) ||
        !Object.hasOwn(m.animations, k) ||
        m.animations[k].loop ||
        m.animations[k].frameMs * m.animations[k].frames.length > 15000
    )
  )
    fail('invalid click actions')
  for (const [id, raw] of Object.entries(m.frames)) {
    let image = validatedFrames.get(raw)
    if (!image) {
      image = readFrame(raw)
      validatedFrames.set(raw, image)
    }
    bytes += image.bytes
    if (bytes > maxBytes) fail('pack image budget exceeded')
    if (dimension && dimension !== `${image.w}x${image.h}`) fail('frames must share dimensions')
    dimension = `${image.w}x${image.h}`
    frames[id] = image.uri
  }
  return {
    pack: {
      schemaVersion: 1,
      id: m.id,
      displayName: m.displayName,
      preview: m.preview,
      frames,
      gaze: m.gaze,
      animations: m.animations,
      clickActions: m.clickActions
    },
    bytes
  }
}
export function parseCustomPet(text: unknown): ValidatedPet {
  if (
    typeof text !== 'string' ||
    text.length > PET_IMPORT_CHARS ||
    Buffer.byteLength(text) > PET_IMPORT_CHARS
  )
    fail('pet import text exceeds budget')
  let value: any
  try {
    value = JSON.parse(text)
  } catch {
    return fail('invalid pet JSON')
  }
  if (!object(value)) fail('invalid pet JSON')
  return validatePetPack(
    { ...value, id: normalizeCustomId(value.id) },
    petFrameFromDataUri,
    PET_CUSTOM_PACK_BYTES
  )
}
