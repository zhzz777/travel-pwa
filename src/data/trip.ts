import { z } from 'zod'
import { CITY_ID, db } from './db'
import type { PlanEntry } from './db'
import { byPlanOrder } from './personal'

const id = z.string().trim().min(1).max(100)
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const timing = {
  time: clock.optional(),
  minutes: z.number().int().min(5).max(720).optional(),
  tentative: z.boolean().optional(),
  skipped: z.boolean().optional(),
  visited: z.boolean().optional(),
}
const option = z.object({
  id,
  name: id,
  summary: z.string().min(1).max(800),
  area: id,
  category: z.enum(['food', 'shop', 'sight', 'cafe', 'play', 'transit']),
  photos: z.array(id),
  context: id.optional(),
  minutes: timing.minutes.unwrap(),
  merchant: z.number().int().min(0).max(5).optional(),
  image: z
    .url({
      protocol: /^https$/,
      hostname:
        /^(img\.guanhai\.com\.cn|www\.qingdaonews\.com|k\.sinaimg\.cn|rmt-oss\.guanhai\.com\.cn|assets\.hyatt\.com)$/,
    })
    .optional(),
  source: z.url({ protocol: /^https$/ }).optional(),
})
const slot = z.object({ label: id, time: clock, ids: z.array(id).nonempty() })
const route = z.object({ title: id, hint: id, stops: z.array(z.object({ id, time: clock })).nonempty() })
export const template = z.object({
  version: z.literal(1),
  cityId: z.literal(CITY_ID),
  title: id,
  merchants: z
    .string()
    .regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/)
    .optional(),
  places: z.array(option).nonempty(),
  days: z
    .array(
      z.object({ date: z.iso.date(), sunset: clock, slots: z.array(slot).nonempty(), routes: z.array(route) }),
    )
    .nonempty(),
})
export type Trip = z.infer<typeof template>
export type Option = z.infer<typeof option>

export async function importTrip(file: File) {
  if (file.size > 2 * 1024 * 1024) throw Error('请选择 2 MB 以内的行程模板。')
  const parsed = template.safeParse(JSON.parse(await file.text()))
  if (!parsed.success) throw Error('请选择青岛行程模板 JSON 文件。')
  const trip = parsed.data
  const ids = new Set(trip.places.map((p) => p.id))
  if (ids.size !== trip.places.length || new Set(trip.days.map((d) => d.date)).size !== trip.days.length)
    throw Error('日期或地点重复。')
  for (const day of trip.days) {
    if (
      day.routes.some((r) => new Set(r.stops.map((s) => s.id)).size !== r.stops.length) ||
      day.slots.some((s) => new Set(s.ids).size !== s.ids.length)
    )
      throw Error('路线或时段内有重复地点。')
    const refs = day.slots.flatMap((s) => s.ids).concat(day.routes.flatMap((r) => r.stops.map((s) => s.id)))
    if (refs.some((key) => !ids.has(key))) throw Error('行程引用了未知地点。')
  }
  // 模板独立于攻略批次，云端刷新攻略后仍可继续选择。
  await db.transaction('rw', db.meta, db.places, db.photos, db.trips, async () => {
    const active = await db.meta.get(CITY_ID)
    if (!active) throw Error('请先载入青岛攻略。')
    const rows = await db.places.bulkGet(trip.places.map((p) => [active.batchId, p.id]))
    if (rows.some((row, i) => row && row.name !== trip.places[i].name)) throw Error('地点名称不匹配，请检查模板。')
    const photoIds = [...new Set(trip.places.flatMap((p) => p.photos))]
    const known = new Set(
      (await db.photos.where('batchId').equals(active.batchId).primaryKeys()).map((key) => key[1]),
    )
    if (photoIds.some((id) => !known.has(id))) throw Error('部分照片未找到，请先更新青岛攻略。')
    await db.trips.put(trip)
  })
}

export type Stop = { id: string; time: string; minutes: number; tentative?: boolean }
export async function changeDay(date: string, expected: PlanEntry[], next: PlanEntry[], database = db) {
  return database.transaction('rw', database.plans, async () => {
    const rows = await database.plans.where('[cityId+date]').equals([CITY_ID, date]).toArray()
    // 其他页面已经改动时拒绝覆盖。撤销也走相同检查。
    if (JSON.stringify(rows.sort(byPlanOrder)) !== JSON.stringify(expected))
      throw Error('行程已变化，请重新操作。')
    if (
      new Set(next.map((item) => item.placeId)).size !== next.length ||
      next.some((item) => item.date !== date || item.cityId !== CITY_ID)
    )
      throw Error('行程包含重复地点或日期不符。')
    const updated = next.map((item, order) => ({ ...item, order }))
    await database.plans.bulkDelete(rows.map((item) => item.id))
    await database.plans.bulkAdd(updated)
    return updated
  })
}

export function appendStops(date: string, rows: PlanEntry[], stops: Stop[]) {
  const next = [...rows]
  for (const stop of stops) {
    const index = next.findIndex((row) => row.placeId === stop.id)
    if (index >= 0 && !next[index].tentative) continue
    const entry: PlanEntry = {
      id: index < 0 ? crypto.randomUUID() : next[index].id,
      cityId: CITY_ID,
      placeId: stop.id,
      date,
      time: stop.time,
      minutes: stop.minutes,
      tentative: !!stop.tentative,
      order: 0,
    }
    if (index >= 0) next.splice(index, 1)
    // 新地点按时间插入，保留已手动调整的相对顺序。
    const before = next.findIndex((row) => row.time && row.time > stop.time)
    next.splice(before < 0 ? next.length : before, 0, entry)
  }
  return next
}
