import { CITY_ID, db } from './db'
import type { LocationOverride } from './db'
import { qingdaoCoord } from './schema'
import type { Place } from './schema'

export type LocationCandidate = Pick<LocationOverride, 'poiName' | 'address' | 'coord'>

export function mergeLocation(place: Place, override?: LocationOverride): Place {
  if (!override || override.placeId !== place.id) return place
  if (override.originalName !== place.name) {
    // 地点改名后，旧确认只作参考，禁止把坐标应用到新的名称。
    return { ...place, status: 'pending', coord: null, checkedAt: null }
  }
  return { ...place, status: 'verified', address: override.address, coord: override.coord, checkedAt: override.checkedAt }
}

export async function confirmLocation(place: Pick<Place, 'id' | 'name'>, candidate: LocationCandidate, database = db) {
  const coord = qingdaoCoord.safeParse(candidate.coord)
  const poiName = candidate.poiName.trim()
  const address = candidate.address.trim()
  if (!coord.success || !poiName || !address) throw new Error('候选地点缺少有效的青岛坐标或描述。')
  const { meta, places, locationOverrides } = database
  await database.transaction('rw', [meta, places, locationOverrides], async () => {
    // 确认前读取最新批次，防止核对页面打开时另一标签页换包。
    const active = await meta.get(CITY_ID)
    const current = active && await places.get([active.batchId, place.id])
    if (!current || current.name !== place.name) throw new Error('攻略内容已更新，请返回地点列表后重新核对。')
    const date = new Date()
    const checkedAt = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((value) => String(value).padStart(2, '0')).join('-')
    await locationOverrides.put({
      cityId: CITY_ID, placeId: place.id, originalName: place.name, poiName, address,
      coord: coord.data, checkedAt,
    })
  })
}

export function revokeLocation(placeId: string, database = db) {
  return database.locationOverrides.delete([CITY_ID, placeId])
}
