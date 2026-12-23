import { z } from 'zod'
import { CITY_ID, db } from './db'
import type { PlanEntry, SavedPlace, TravelDatabase } from './db'

// 可修改参数：备注长度。备份校验与备注编辑共用限制。
export const NOTE_LIMIT = 4000
const localDateSchema = z.iso.date()
type PlaceKey = [typeof CITY_ID, string]
const placeKey = (placeId: string): PlaceKey => [CITY_ID, placeId]

export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-')
}

export function byPlanOrder(a: PlanEntry, b: PlanEntry) {
  return a.order - b.order || a.id.localeCompare(b.id)
}

export async function readPersonalRows(database: TravelDatabase) {
  const [saved, notes, plans, locationOverrides] = await Promise.all([
    database.saved.where('cityId').equals(CITY_ID).toArray(),
    database.notes.where('cityId').equals(CITY_ID).toArray(),
    database.plans.where('cityId').equals(CITY_ID).toArray(),
    database.locationOverrides.where('cityId').equals(CITY_ID).toArray(),
  ])
  return { saved, notes, plans, locationOverrides }
}

export type PersonalRows = Awaited<ReturnType<typeof readPersonalRows>>

export function personalTables(database: TravelDatabase) {
  return [database.saved, database.notes, database.plans, database.locationOverrides]
}

export function readUserPlaces(database = db) {
  return database.transaction('r', [database.saved, database.notes, database.plans], async () => {
    const [saved, notes, plans] = await Promise.all([
      database.saved.where('cityId').equals(CITY_ID).toArray(),
      database.notes.where('cityId').equals(CITY_ID).toArray(),
      database.plans.where('cityId').equals(CITY_ID).toArray(),
    ])
    return { saved, notes, plans }
  })
}

export type UserPlaces = Awaited<ReturnType<typeof readUserPlaces>>

export async function toggleSaved(placeId: string, database = db) {
  const key = placeKey(placeId)
  return database.transaction('rw', database.saved, async () => {
    if (await database.saved.get(key)) await database.saved.delete(key)
    else await database.saved.add({ cityId: CITY_ID, placeId, status: 'saved' })
  })
}

export async function setSavedStatus(placeId: string, status: SavedPlace['status'], database = db) {
  await database.transaction('rw', database.saved, async () => {
    if (await database.saved.get(placeKey(placeId))) {
      await database.saved.update(placeKey(placeId), { status })
    }
  })
}

export function removeSaved(placeId: string, database = db) {
  return database.saved.delete(placeKey(placeId))
}

export async function savePlaceNote(placeId: string, raw: string, database = db) {
  const text = raw.trim()
  if (text.length > NOTE_LIMIT) throw new Error('备注超出长度限制。')
  if (text) await database.notes.put({ cityId: CITY_ID, placeId, text })
  else await database.notes.delete(placeKey(placeId))
}

export function addPlaceToPlan(placeId: string, date: string, database = db) {
  if (!localDateSchema.safeParse(date).success) return Promise.reject(new Error('请选择有效的行程日期。'))
  return database.transaction('rw', database.plans, async () => {
    const entries = await database.plans.where('[cityId+date]').equals([CITY_ID, date]).toArray()
    if (entries.some((entry) => entry.placeId === placeId)) return false
    const order = entries.reduce((highest, entry) => Math.max(highest, entry.order), -1) + 1
    await database.plans.add({ id: JSON.stringify([CITY_ID, date, placeId]), cityId: CITY_ID, placeId, date, order })
    return true
  })
}

export function movePlanEntry(id: string, direction: -1 | 1, database = db) {
  return database.transaction('rw', database.plans, async () => {
    const selected = await database.plans.get(id)
    if (!selected || selected.cityId !== CITY_ID) return
    const entries = (await database.plans.where('[cityId+date]').equals([CITY_ID, selected.date]).toArray()).sort(byPlanOrder)
    const current = entries.findIndex((entry) => entry.id === id)
    const target = current + direction
    if (current < 0 || target < 0 || target >= entries.length) return
    ;[entries[current], entries[target]] = [entries[target], entries[current]]
    // 统一重编号，旧数据即使有同序号也能可靠移动。
    await database.plans.bulkPut(entries.map((entry, order) => ({ ...entry, order })))
  })
}

export async function removePlanEntry(id: string, database = db) {
  await database.transaction('rw', database.plans, async () => {
    const entry = await database.plans.get(id)
    if (entry?.cityId === CITY_ID) await database.plans.delete(id)
  })
}
