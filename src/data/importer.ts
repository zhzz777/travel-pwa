import { CITY_ID, db } from './db'
import type { ActiveBatch, TravelDatabase } from './db'
import { decodePhoto, ImportError, MAX_PACK_BYTES, parsePack } from './schema'
import type { Pack } from './schema'

// 可修改参数：控制单批照片解码后一次写入的数量。
const PHOTO_BATCH_SIZE = 8
export type ImportProgress = { phase: 'reading' | 'saving'; done: number; total: number }

export async function storePack(
  database: TravelDatabase,
  pack: Pack,
  progress: (value: ImportProgress) => void,
): Promise<ActiveBatch> {
  const batchId = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('')
  const { guides, sections, photos, places, routes, meta, locationOverrides } = database
  const active: ActiveBatch = {
    cityId: CITY_ID, batchId, importedAt: new Date().toISOString(),
    counts: {
      guides: pack.guides.length, sections: pack.sections.length, photos: pack.photos.length,
      places: pack.places.length, routes: pack.routes.length,
    },
    firstPhotoId: pack.photos[0]?.id,
  }

  // 写入、切换和清理都在同一事务。任何错误会自动回滚，且不会出现遗留的临时批次。
  await database.transaction('rw', [guides, sections, photos, places, routes, meta, locationOverrides], async () => {
    const previous = await meta.get(CITY_ID)
    await guides.bulkAdd(pack.guides.map((item) => ({ ...item, batchId })))
    await sections.bulkAdd(pack.sections.map((item, order) => ({ ...item, order, batchId })))
    await places.bulkAdd(pack.places.map((item) => ({ ...item, batchId })))
    await routes.bulkAdd(pack.routes.map((item) => ({ ...item, batchId })))
    for (let offset = 0; offset < pack.photos.length; offset += PHOTO_BATCH_SIZE) {
      const rows = pack.photos.slice(offset, offset + PHOTO_BATCH_SIZE)
        .map((photo, index) => ({ ...decodePhoto(photo, offset + index), batchId }))
      await photos.bulkAdd(rows)
      progress({ phase: 'saving', done: offset + rows.length, total: pack.photos.length })
    }
    if (previous) {
      for (const table of [guides, sections, photos, places, routes]) {
        await table.where('batchId').equals(previous.batchId).delete()
      }
    }
    // 一次导入攻略及位置，保留本机已确认的同名地点和个人资料。
    if (pack.locationOverrides?.length) {
      const local = await locationOverrides.where('cityId').equals(CITY_ID).toArray()
      const existing = new Map(local.map((row) => [row.placeId, row.originalName]))
      await locationOverrides.bulkPut(pack.locationOverrides.filter((row) => existing.get(row.placeId) !== row.originalName))
    }
    await meta.put(active)
  })
  return active
}

export async function importFile(
  file: Blob, progress: (value: ImportProgress) => void, database = db,
) {
  if (!file.size || file.size > MAX_PACK_BYTES) {
    throw new ImportError('请选择非空的 JSON 攻略包，文件大小上限为 ' + (MAX_PACK_BYTES / 1024 ** 2) + ' MiB。')
  }
  progress({ phase: 'reading', done: 0, total: 0 })
  const pack = parsePack(await file.text())
  progress({ phase: 'saving', done: 0, total: pack.photos.length })
  return storePack(database, pack, progress)
}

export function importErrorMessage(error: unknown): string {
  if (error instanceof ImportError) return error.message
  const pending: unknown[] = [error]
  const seen = new Set<object>()
  while (pending.length > 0) {
    const cause = pending.pop()
    if (typeof cause !== 'object' || cause === null || seen.has(cause)) continue
    seen.add(cause)
    if ('name' in cause && cause.name === 'QuotaExceededError') {
      return '设备可用空间不足，旧攻略仍保留。请释放空间后重试。'
    }
    if ('inner' in cause) pending.push(cause.inner)
    if ('failures' in cause && Array.isArray(cause.failures)) pending.push(...cause.failures)
  }
  return '无法保存攻略，旧攻略仍保留。请检查浏览器存储是否可用后重试。'
}
