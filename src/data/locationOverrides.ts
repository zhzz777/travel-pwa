import { CITY_ID, db, currentTrip } from './db'
import type { LocatedBranch, LocationOverride } from './db'
import { qingdaoCoord } from './schema'
import type { Place } from './schema'

export type LocationCandidate = Pick<LocationOverride, 'poiName' | 'address' | 'coord'>

export function verifiedBranches(place: Place, override?: LocationOverride): LocatedBranch[] {
  if (place.status !== 'verified' || override?.originalName !== place.name || !override.branchLabel) return []
  return [{ label: override.branchLabel, address: override.address, coord: override.coord }, ...override.branches ?? []]
}

export function branchTitle(name: string, label: string) {
  const suffix = /[（(]([^（()）]+)[)）]$/.exec(name)
  if (suffix?.[1] === label || name.endsWith(label)) return name
  const brand = suffix ? name.slice(0, suffix.index).trimEnd() : name
  return `${brand}（${label}）`
}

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
  await database.transaction('rw', [meta, places, locationOverrides, database.trips], async () => {
    // 确认前读取最新批次，防止核对页面打开时另一标签页换包。
    const active = await meta.get(CITY_ID)
    const current = active && (await places.get([active.batchId, place.id]) ??
      (await currentTrip(database, active.batchId))?.places.find(p => p.id === place.id))
    if (!current || current.name !== place.name) throw new Error('攻略内容已更新，请返回地点列表后重新核对。')
    const date = new Date()
    const checkedAt = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((value) => String(value).padStart(2, '0')).join('-')
    const previous = await locationOverrides.get([CITY_ID, place.id])
    const exactBranch = previous?.originalName === place.name && previous.branchLabel
      ? [{ label: previous.branchLabel, coord: previous.coord }, ...previous.branches ?? []]
        .find((branch) => branch.coord[0] === coord.data[0] && branch.coord[1] === coord.data[1])
      : undefined
    // 重新确认已标注的同一门店时保留其他门店。新地址仍按一次独立核对处理。
    await locationOverrides.put({
      cityId: CITY_ID, placeId: place.id, originalName: place.name, poiName, address,
      coord: coord.data, checkedAt,
      ...(exactBranch && previous?.branchLabel && {
        branchLabel: exactBranch.label,
        branches: [{ label: previous.branchLabel, coord: previous.coord, address: previous.address }, ...previous.branches ?? []]
          .filter((branch) => branch.label !== exactBranch.label),
      }),
    })
  })
}

export function revokeLocation(placeId: string, database = db) {
  return database.locationOverrides.delete([CITY_ID, placeId])
}
