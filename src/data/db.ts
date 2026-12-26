import newYear from './newYear.json'
import type { Trip } from './trip'
import Dexie from 'dexie'
import type { EntityTable, Table } from 'dexie'
import type { Guide, Place, Route, Section, StoredImage } from './schema'

export const CITY_ID = 'qingdao'
type BatchRow<T> = T & { batchId: string }
export type Counts = Record<'guides' | 'sections' | 'photos' | 'places' | 'routes', number>
export type ActiveBatch = {
  cityId: typeof CITY_ID
  batchId: string
  importedAt: string
  counts: Counts
  firstPhotoId?: string
}
export type PlaceReference = { cityId: typeof CITY_ID; placeId: string }
export type PlanEntry = PlaceReference & { id: string; date: string; order: number; time?: string; minutes?: number; tentative?: boolean; skipped?: boolean; visited?: boolean }
export type SavedPlace = PlaceReference & { status: 'saved' | 'visited' }
export type PlaceNote = PlaceReference & { text: string }

export type LocatedBranch = { label: string; address: string; coord: [number, number] }
export type LocationOverride = PlaceReference & {
  originalName: string
  poiName: string
  address: string
  coord: [number, number]
  checkedAt: string
  branchLabel?: string
  branches?: LocatedBranch[]
}

export class TravelDatabase extends Dexie {
  declare personalPhotos: EntityTable<{id:string; placeId:string; blob:Blob; caption:string}, 'id'>
  declare trips: EntityTable<Trip, 'cityId'>
  declare guides: Table<BatchRow<Guide>, [string, string]>
  declare sections: Table<BatchRow<Section & { order: number }>, [string, number]>
  declare photos: Table<BatchRow<StoredImage>, [string, string]>
  declare places: Table<BatchRow<Place>, [string, string]>
  declare routes: Table<BatchRow<Route>, [string, string]>
  declare meta: EntityTable<ActiveBatch, 'cityId'>
  declare saved: Table<SavedPlace, [string, string]>
  declare notes: Table<PlaceNote, [string, string]>
  declare plans: EntityTable<PlanEntry, 'id'>
  declare locationOverrides: Table<LocationOverride, [string, string]>

  // 可修改参数：正式资料库名称。演示只读取内置数据。
  constructor(name = 'travel-app-personal') {
    super(name)
    this.version(1).stores({
      guides: '[batchId+id], batchId',
      sections: '[batchId+order], batchId',
      photos: '[batchId+id], batchId',
      places: '[batchId+id], batchId',
      routes: '[batchId+id], batchId',
      meta: 'cityId',
      saved: '[cityId+placeId], cityId',
      notes: '[cityId+placeId], cityId',
      plans: 'id, cityId, [cityId+placeId], [cityId+date]',
    })
    // 独立于攻略批次，升级数据库时保留旧资料和收藏。
    this.version(2).stores({ locationOverrides: '[cityId+placeId], cityId' })
    this.version(3).stores({ trips: 'cityId' })
    this.version(4).stores({ personalPhotos: 'id, [placeId+id]' })
  }
}

export const db = new TravelDatabase()

// 优先使用本机模板。用已有攻略的地点标识识别青岛资料，旧安装升级时无需重新导入。
export async function currentTrip(database: TravelDatabase, batchId: string) {
  const local = await database.trips.get(CITY_ID)
  if (local) return local
  const anchor = newYear.places.find(place => place.name === '海之恋公园')!
  const place = await database.places.get([batchId, anchor.id])
  return place?.name === anchor.name ? newYear as Trip : undefined
}

export async function getLibraryStatus(database = db) {
  const { meta, places, saved, notes, plans } = database
  return database.transaction('r', [meta, places, saved, notes, plans, database.trips], async () => {
    const active = await meta.get(CITY_ID)
    if (!active) return { active: null, missingPlaces: 0 }
    const references = await Promise.all([saved, notes, plans].map((table) =>
      table.where('cityId').equals(CITY_ID).toArray(),
    ))
    const referencedIds = new Set(references.flat().map((row) => row.placeId))
    const keys = await places.where('batchId').equals(active.batchId).primaryKeys()
    for (const place of (await currentTrip(database, active.batchId))?.places ?? []) referencedIds.delete(place.id)
    for (const [, id] of keys) referencedIds.delete(id)
    return { active, missingPlaces: referencedIds.size }
  })
}

export type LibraryStatus = Awaited<ReturnType<typeof getLibraryStatus>>
