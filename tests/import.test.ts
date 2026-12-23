import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CITY_ID, getLibraryStatus, TravelDatabase } from '../src/data/db'
import { importErrorMessage, importFile } from '../src/data/importer'
import { MAX_PACK_BYTES } from '../src/data/schema'
import type { Pack } from '../src/data/schema'

// 单像素测试图只用于验证 Blob 写入，和真实攻略无关。
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII='
function makePack(): Pack {
  return {
    schemaVersion: 1, cityId: CITY_ID,
    guides: [{ id: 'guide', title: '测试攻略', body: '', photoIds: ['image'] }],
    sections: [{ title: '测试章节', body: '' }],
    photos: [{ id: 'image', caption: '测试像素', mime: 'image/png', base64: pixel }],
    places: [{ id: 'place', name: '测试地点', category: 'sight', summary: '', status: 'pending',
      address: null, checkedAt: null, coord: null, guideIds: ['guide'], photoIds: [] }],
    routes: [{ id: 'route', title: '测试路线', guideIds: ['guide'], placeIds: ['place'] }],
  }
}
const asFile = (value: unknown) => new Blob([JSON.stringify(value)])
const progress = () => undefined

describe('本地攻略导入', () => {
  let database: TravelDatabase
  beforeEach(() => { database = new TravelDatabase('travel-app-test-' + crypto.randomUUID()) })
  afterEach(async () => { await database.delete() })

  it('刷新连接后仍可读取章节和 Blob，重复导入只保留当前批次', async () => {
    const old = await importFile(asFile(makePack()), progress, database)
    const active = await importFile(asFile(makePack()), progress, database)
    expect(active.batchId).not.toBe(old.batchId)
    database.close()
    const reopened = new TravelDatabase(database.name)
    try {
      expect((await getLibraryStatus(reopened)).active?.counts).toEqual({
        guides: 1, sections: 1, photos: 1, places: 1, routes: 1,
      })
      expect(await reopened.sections.get([active.batchId, 0])).toMatchObject({ title: '测试章节' })
      expect((await reopened.photos.get([active.batchId, 'image']))?.blob.type).toBe('image/png')
      expect(await Promise.all([reopened.guides, reopened.sections, reopened.photos,
        reopened.places, reopened.routes].map((table) => table.count()))).toEqual([1, 1, 1, 1, 1])
    } finally {
      reopened.close()
    }
  })

  it('拒绝错误版本、重复 ID、悬空引用、非法坐标、空包和超限文件', async () => {
    const pack = makePack()
    const old = await importFile(asFile(pack), progress, database)
    const wrongCoordinate = { ...pack.places[0], coord: [120, 36] }
    const oversize = { size: MAX_PACK_BYTES + 1 } as Blob
    const cases: [Blob, string][] = [
      [asFile({ ...pack, schemaVersion: 99 }), '版本'],
      [asFile({ ...pack, places: [...pack.places, ...pack.places] }), '重复'],
      [asFile({ ...pack, photos: [] }), '不存在'],
      [asFile({ ...pack, places: [wrongCoordinate] }), 'coord'],
      [new Blob(), '非空'],
      [oversize, '64 MiB'],
    ]
    for (const [file, message] of cases) {
      await expect(importFile(file, progress, database)).rejects.toThrow(message)
    }
    expect((await getLibraryStatus(database)).active?.batchId).toBe(old.batchId)
  })

  it('遇到坏图或模拟空间不足会回滚临时写入', async () => {
    const pack = makePack()
    const old = await importFile(asFile(pack), progress, database)
    const badPhoto = { ...pack.photos[0], base64: 'AAAA' }
    await expect(importFile(asFile({ ...pack, photos: [badPhoto] }), progress, database))
      .rejects.toThrow('照片第 1 项')
    database.photos.hook('creating', () => { throw new DOMException('模拟配额错误', 'QuotaExceededError') })
    try {
      await importFile(asFile(pack), progress, database)
      throw new Error('预期写入失败')
    } catch (error) {
      expect(importErrorMessage(error)).toContain('空间不足')
    }
    expect((await getLibraryStatus(database)).active?.batchId).toBe(old.batchId)
    expect(await database.guides.count()).toBe(1)
    expect(await database.photos.count()).toBe(1)
  })

  it('更新保留用户记录，对缺失地点按地点去重提示', async () => {
    const pack = makePack()
    await importFile(asFile(pack), progress, database)
    const reference = { cityId: CITY_ID, placeId: 'place' } as const
    await database.saved.add({ ...reference, status: 'saved' })
    await database.notes.add({ ...reference, text: '保留备注' })
    await database.plans.add({ ...reference, id: 'plan', date: '2026-12-23', order: 0 })
    await importFile(asFile({ ...pack, places: [], routes: [] }), progress, database)
    expect((await getLibraryStatus(database)).missingPlaces).toBe(1)
    expect(await database.saved.count()).toBe(1)
    expect(await database.notes.count()).toBe(1)
    expect(await database.plans.count()).toBe(1)
  })
})
