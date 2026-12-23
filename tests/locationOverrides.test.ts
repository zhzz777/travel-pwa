import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CITY_ID, TravelDatabase } from '../src/data/db'
import { readCatalog } from '../src/data/catalog'
import { storePack } from '../src/data/importer'
import { confirmLocation, revokeLocation } from '../src/data/locationOverrides'
import type { LocationCandidate } from '../src/data/locationOverrides'
import type { Pack, Place } from '../src/data/schema'

const sample: LocationCandidate = { poiName: '虚构候选', address: '测试道路', coord: [120.1, 36.1] }
const points: Place[] = ['甲', '乙', '丙'].map((label) => ({
  id: label, name: '虚构地点' + label, category: 'sight', summary: '',
  guideIds: [], photoIds: [], status: 'pending', address: null, coord: null, checkedAt: null,
}))
const pack: Pack = { schemaVersion: 1, cityId: CITY_ID, guides: [], sections: [], photos: [], routes: [], places: points }
const ignoreProgress = () => undefined

describe('地点核对', () => {
  let database: TravelDatabase
  beforeEach(() => { database = new TravelDatabase('travel-location-test-' + crypto.randomUUID()) })
  afterEach(async () => { await database.delete() })

  it('三处确认位置和一条收藏在换包后保留，导入原始记录仍待核对', async () => {
    await storePack(database, pack, ignoreProgress)
    for (const place of points) await confirmLocation(place, sample, database)
    await database.saved.add({ cityId: CITY_ID, placeId: points[0].id, status: 'saved' })
    const active = await storePack(database, pack, ignoreProgress)
    expect((await readCatalog(active.batchId, database)).places.map((place) => place.status))
      .toEqual(['verified', 'verified', 'verified'])
    expect((await database.places.toArray()).every((place) => place.status === 'pending')).toBe(true)
    expect(await database.saved.count()).toBe(1)
    await revokeLocation(points[0].id, database)
    expect((await readCatalog(active.batchId, database)).placeById.get(points[0].id)?.status).toBe('pending')
  })

  it('改名和消失都需要复核，旧页面无法覆盖新地点', async () => {
    await storePack(database, pack, ignoreProgress)
    await confirmLocation(points[0], sample, database)
    await confirmLocation(points[1], sample, database)
    const renamed = { ...points[0], name: '新名称' }
    const active = await storePack(database, { ...pack, places: [renamed, points[2]] }, ignoreProgress)
    const catalog = await readCatalog(active.batchId, database)
    expect(catalog.placeById.get(renamed.id)).toMatchObject({ status: 'pending', coord: null })
    expect(catalog.missingLocationOverrides.map((item) => item.placeId)).toEqual([points[1].id])
    await expect(confirmLocation(points[0], sample, database)).rejects.toThrow('已更新')
    await expect(confirmLocation(renamed, { ...sample, coord: [10, 20] }, database)).rejects.toThrow('坐标')
    expect(await database.locationOverrides.count()).toBe(2)
  })

  it('升级旧数据库时保留已有表中的用户记录', async () => {
    const previous = new Dexie(database.name)
    previous.version(1).stores({
      guides: '[batchId+id], batchId', sections: '[batchId+order], batchId', photos: '[batchId+id], batchId',
      places: '[batchId+id], batchId', routes: '[batchId+id], batchId', meta: 'cityId',
      saved: '[cityId+placeId], cityId', notes: '[cityId+placeId], cityId',
      plans: 'id, cityId, [cityId+placeId], [cityId+date]',
    })
    await previous.table('saved').add({ cityId: CITY_ID, placeId: points[0].id, status: 'saved' })
    previous.close()
    expect(await database.saved.count()).toBe(1)
    expect(await database.locationOverrides.count()).toBe(0)
  })
})
