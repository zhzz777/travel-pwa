import 'fake-indexeddb/auto'
import newYear from '../src/data/newYear.json'
import { template } from '../src/data/trip'
import { readCatalog } from '../src/data/catalog'
import { expect, it } from 'vitest'
import { TravelDatabase } from '../src/data/db'
import { createUserBackup, previewUserBackup, restoreUserBackup } from '../src/data/backup'
import { appendStops, changeDay } from '../src/data/trip'

it('整条路线复用旧站点、保留时间、提升待定并拦截过期撤销', async () => {
  const db = new TravelDatabase(crypto.randomUUID())
  const date = '2027-01-01'
  const first = { id: 'first', time: '10:30', minutes: 45 }
  const second = { id: 'second', time: '12:30', minutes: 60 }
  try {
    const initial = await changeDay(date, [], appendStops(date, [], [first, { ...second, tentative: true }]), db)
    const merged = appendStops(date, initial, [{ ...first, time: '09:30' }, second])
    const after = await changeDay(date, initial, merged, db)
    expect(after.map((p) => p.time)).toEqual(['10:30', '12:30'])
    expect(after[1].tentative).toBe(false)
    await expect(changeDay(date, initial, [], db)).rejects.toThrow('行程已变化')
    const copy = await createUserBackup(db)
    await changeDay(date, after, initial, db)
    const preview = await previewUserBackup(copy, db)
    expect(preview.conflicts).toEqual([{ kind: 'plans', key: date }])
    await restoreUserBackup(preview, 'backup', db)
    expect((await db.plans.get(after[1].id))?.tentative).toBe(false)
  } finally {
    await db.delete()
  }
})

it('已有青岛攻略自动启用公开元旦模板，保留本机模板优先级', async () => {
  const db = new TravelDatabase(crypto.randomUUID())
  try {
    expect(newYear).toEqual(template.parse(newYear))
    expect(JSON.stringify(newYear)).not.toMatch(/base64,|勾选记录|截图人均|"merchant"/)
    const trip = template.parse(newYear)
    const point = trip.places.find(p=>p.name === '海之恋公园')!
    await db.places.add({
      batchId:'old', id:point.id, name:point.name, category:'sight', guideIds:[], summary:'',
      photoIds:[], status:'pending', coord:null, checkedAt:null, address:null,
    })
    const catalog = await readCatalog('old', db)
    expect(catalog.trip?.places).toHaveLength(72)
    const routes = trip.days.flatMap(day=>day.routes)
    expect(routes).toHaveLength(12)
    const ids = trip.days.flatMap(day=>day.slots.flatMap(slot=>slot.ids))
    expect(new Set(ids).size).toBe(trip.places.length)
    for (const id of ids.concat(routes.flatMap(route=>route.stops.map(stop=>stop.id)))) {
      expect(catalog.placeById.has(id)).toBe(true)
    }
    await db.trips.put({...trip,title:'本机模板'})
    expect((await readCatalog('old',db)).trip?.title).toBe('本机模板')
  } finally {
    await db.delete()
  }
})
