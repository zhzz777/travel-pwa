import { z } from 'zod'

// 可修改参数：允许导入的大小上限，以及青岛经纬度的粗筛范围。
export const MAX_PACK_BYTES = 64 * 1024 * 1024
const longitude = z.number().gt(118).lt(122)
const latitude = z.number().gt(34).lt(38)
export const qingdaoCoord = z.tuple([longitude, latitude])
const id = z.string().min(1)
const text = z.string().trim().min(1)
const guide = z.object({ id, title: text, body: z.string(), photoIds: z.array(id) })
const section = z.object({ title: text, body: z.string() })
const photo = z.object({ id, caption: z.string(), mime: z.enum(['image/webp', 'image/png']), base64: id })
// 导入包和个人备份共用位置校验，分店地址和坐标必须成对提供。
const reference = { cityId: z.literal('qingdao'), placeId: id.max(256) }
const branchLabel = z.string().trim().min(1).max(80)
export const locationOverridesSchema = z.array(z.strictObject({
    ...reference, originalName: z.string().trim().min(1), poiName: z.string().trim().min(1),
    address: z.string().trim().min(1), coord: qingdaoCoord, checkedAt: z.iso.date(),
    branchLabel: branchLabel.optional(),
    branches: z.array(z.strictObject({ label: branchLabel, address: z.string().trim().min(1), coord: qingdaoCoord })).optional(),
  }))
const placeFields = {
  id, name: text, category: z.enum(['food', 'cafe', 'sight', 'photo', 'stay', 'shop', 'transit', 'play']),
  summary: z.string(), guideIds: z.array(id), photoIds: z.array(id),
}
const place = z.discriminatedUnion('status', [
  z.object({ ...placeFields, status: z.literal('pending'), coord: z.null(),
    mapLookup: z.object({ query: text.max(80), name: text.max(80), address: text.max(80) }).optional(),
    mapHint: z.object({ coord: qingdaoCoord, address: text }).optional(),
    address: z.string().nullable(), checkedAt: z.iso.date().nullable() }),
  z.object({ ...placeFields, status: z.literal('verified'), coord: qingdaoCoord,
    address: text, checkedAt: z.iso.date() }),
])
const route = z.object({ id, title: text, placeIds: z.array(id), guideIds: z.array(id) })
const packSchema = z.object({
  schemaVersion: z.literal(1), cityId: z.literal('qingdao'),
  locationOverrides: locationOverridesSchema.optional(),
  guides: z.array(guide), sections: z.array(section), photos: z.array(photo),
  places: z.array(place), routes: z.array(route),
})

export type Guide = z.infer<typeof guide>
export type Section = z.infer<typeof section>
export type Photo = z.infer<typeof photo>
export type Place = z.infer<typeof place>
export type Route = z.infer<typeof route>
export type Pack = z.infer<typeof packSchema>
export type StoredImage = Omit<Photo, 'base64'> & { blob: Blob }

export class ImportError extends Error {
  override name = 'ImportError'
}

function collectIds(items: readonly { id: string }[], collection: string) {
  const ids = new Set<string>()
  items.forEach(({ id }, index) => {
    if (ids.has(id)) throw new ImportError(collection + ' 第 ' + (index + 1) + ' 项的 ID 重复。')
    ids.add(id)
  })
  return ids
}

export function parsePack(source: string): Pack {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    throw new ImportError('无法解析攻略文件，请选择有效的 JSON 导入包。')
  }
  const result = packSchema.safeParse(raw)
  if (!result.success) {
    // 只报告字段位置，避免把正文、照片 Base64 或无效输入写入界面和日志。
    const path = result.error.issues[0].path.join('.')
    throw new ImportError(path === 'schemaVersion' ? '只支持版本 1 的攻略包。' :
      '攻略包字段无效' + (path ? '（' + path + '）' : '') + '。')
  }
  const pack = result.data
  const guides = collectIds(pack.guides, '攻略')
  const places = collectIds(pack.places, '地点')
  const byId = new Map(pack.places.map((item) => [item.id, item.name]))
  const located = new Set<string>()
  for (const row of pack.locationOverrides ?? []) {
    const labels = [row.branchLabel, ...row.branches?.map((branch) => branch.label) ?? []]
    if (located.has(row.placeId) || byId.get(row.placeId) !== row.originalName ||
      (labels.length > 1 && !row.branchLabel) || new Set(labels).size !== labels.length) {
      throw new ImportError('攻略包的位置与地点名称或分店记录不一致。')
    }
    located.add(row.placeId)
  }
  const photos = collectIds(pack.photos, '照片')
  collectIds(pack.routes, '路线')
  const check = (references: string[], keys: Set<string>, label: string) => {
    if (references.some((key) => !keys.has(key))) throw new ImportError(label + '引用了不存在的条目。')
  }
  pack.guides.forEach((g, i) => check(g.photoIds, photos, '攻略第 ' + (i + 1) + ' 项'))
  pack.places.forEach((p, i) => {
    check(p.guideIds, guides, '地点第 ' + (i + 1) + ' 项')
    check(p.photoIds, photos, '地点第 ' + (i + 1) + ' 项')
  })
  pack.routes.forEach((r, i) => {
    check(r.placeIds, places, '路线第 ' + (i + 1) + ' 项')
    check(r.guideIds, guides, '路线第 ' + (i + 1) + ' 项')
  })
  return pack
}

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10]

export function decodePhoto({ base64, id, caption, mime }: Photo, index: number): StoredImage {
  const badImage = () => new ImportError('照片第 ' + (index + 1) + ' 项内容无效或与声明的格式不符。')
  let binary: string
  try {
    if (base64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(base64)) throw badImage()
    binary = atob(base64)
  } catch {
    throw badImage()
  }
  const bytes = new Uint8Array(binary.length)
  for (let offset = 0; offset < bytes.length; offset++) bytes[offset] = binary.charCodeAt(offset)
  const data = new DataView(bytes.buffer)
  const valid = mime === 'image/png'
    ? bytes.length >= 45 && pngSignature.every((byte, offset) => bytes[offset] === byte) &&
      binary.slice(12, 16) === 'IHDR' && data.getUint32(8) === 13 &&
      data.getUint32(16) > 0 && data.getUint32(20) > 0 &&
      binary.slice(-8, -4) === 'IEND' && data.getUint32(bytes.length - 12) === 0
    : bytes.length >= 20 && binary.startsWith('RIFF') && binary.slice(8, 12) === 'WEBP' &&
      data.getUint32(4, true) + 8 === bytes.length &&
      ['VP8 ', 'VP8L', 'VP8X'].includes(binary.slice(12, 16)) &&
      data.getUint32(16, true) <= bytes.length - 20
  if (!valid) throw badImage()
  return { id, caption, mime, blob: new Blob([bytes], { type: mime }) }
}
