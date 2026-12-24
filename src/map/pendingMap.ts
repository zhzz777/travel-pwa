import type { LocationCandidate } from '../data/locationOverrides'
import type { Place } from '../data/schema'
import { qingdaoCoord } from '../data/schema'
import type { MapPoint } from './placeMap'
import type { Coord } from './sdkTypes'

export type CandidatePreviews = ReadonlyMap<string, LocationCandidate>
export type MapPin = MapPoint & { category?: Place['category']; preview?: { kind: 'candidate' | 'area' | 'city'; placeIds: string[]; address?: string } }

// 可修改参数：地图默认中心，也用作待定位目录入口的城市级参考点。
export const QINGDAO_MAP_CENTER: Coord = [120.38, 36.07]

// 可修改参数：公共片区参考点（GCJ-02）。坐标取自 OpenStreetMap 公共地标并转换。
// 片区匹配仅使用地点名称和地址，避免把同一攻略里的其他地名当成此地点的位置。
const areas: { name: string; clue: RegExp; coord: Coord }[] = [
  { name: '台东', clue: /台东|十五大街/, coord: [120.35412, 36.08223] },
  { name: '李村', clue: /李村/, coord: [120.42510, 36.15917] },
  { name: '石老人', clue: /石老人/, coord: [120.46481, 36.09338] },
  { name: '五四广场', clue: /五四广场/, coord: [120.38482, 36.06189] },
  { name: '奥帆中心', clue: /奥帆中心|奥帆路/, coord: [120.39627, 36.05598] },
  { name: '信号山', clue: /信号山/, coord: [120.33162, 36.06658] },
  { name: '八大关', clue: /八大关|太平角/, coord: [120.35074, 36.05402] },
  { name: '小麦岛', clue: /小麦岛/, coord: [120.43065, 36.05454] },
  { name: '仰口', clue: /仰口/, coord: [120.66664, 36.23803] },
  { name: '老城中山路', clue: /上街里|银鱼巷|大鲍岛|中山路|四方路|芝罘路/, coord: [120.32094, 36.06549] },
  { name: '流清河', clue: /流清河|东麦窑/, coord: [120.60987, 36.12271] },
  { name: '团岛', clue: /团岛|西陵峡/, coord: [120.31292, 36.06043] },
  { name: '青山渔村', clue: /青山渔村|垭口/, coord: [120.68278, 36.14571] },
  { name: '浦里', clue: /浦里/, coord: [120.62813, 36.30632] },
]

export function pinKey(point: MapPin) {
  return JSON.stringify([point.preview?.kind ?? 'verified', point.id, point.branchLabel ?? ''])
}

export function pendingMap(places: Place[], candidates: CandidatePreviews) {
  const pins: MapPin[] = []
  const grouped = new Map<string, string[]>()
  const unlocated: Place[] = []
  for (const place of places) {
    if (place.status !== 'pending') continue
    // 私人攻略包的参考位置随批次保存，只用于地图展示。
    const candidate = candidates.get(place.id) ?? place.mapHint
    if (candidate && qingdaoCoord.safeParse(candidate.coord).success) {
      pins.push({ id: place.id, name: place.name, coord: candidate.coord,
        preview: { kind: 'candidate', placeIds: [place.id], address: candidate.address } })
      continue
    }
    const region = areas.filter(({ clue }) => clue.test(`${place.name} ${place.address ?? ''}`))
    if (region.length !== 1) {
      unlocated.push(place)
      continue
    }
    const name = region[0].name
    const ids = grouped.get(name) ?? []
    ids.push(place.id)
    grouped.set(name, ids)
  }
  for (const { name, coord } of areas) {
    const placeIds = grouped.get(name)
    if (placeIds) pins.push({ id: name, name, coord, preview: { kind: 'area', placeIds } })
  }
  if (unlocated.length) {
    // 目录入口共用一个位置，原地点仍没有坐标，不能用于导航。
    pins.push({ id: 'qingdao', name: '青岛 · 待定位', coord: QINGDAO_MAP_CENTER,
      preview: { kind: 'city', placeIds: unlocated.map(({ id }) => id) } })
  }
  return { pins, unlocated }
}
