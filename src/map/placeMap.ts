import { canNavigate } from './navigation'
import type { Coord } from './sdkTypes'
import type { Catalog } from '../data/catalog'
import { matchesSearch } from '../data/catalog'
import type { Place } from '../data/schema'
import type { LocationOverride } from '../data/db'
import { branchTitle, verifiedBranches } from '../data/locationOverrides'

export type MapPoint = { id: string; name: string; coord: Coord; branchLabel?: string; address?: string }
export type MapSession = { viewport?: { signature: string; center: Coord; zoom: number } }

export function selectPlaces(places: Place[], criteria: { query: string; category: string; review: string },
  overrides?: ReadonlyMap<string, LocationOverride>) {
  const { query, category, review } = criteria
  return places.filter((place) =>
    (!['verified', 'pending'].includes(review) || place.status === review) &&
    (!category || place.category === category) &&
    matchesSearch(query, place.name, place.summary, place.address ?? '',
      ...verifiedBranches(place, overrides?.get(place.id)).flatMap(({ label, address }) => [label, address])),
  )
}

export function getMapPoints(places: Place[], overrides?: ReadonlyMap<string, LocationOverride>): MapPoint[] {
  return places.flatMap((place) => {
    if (!canNavigate(place) || !place.coord) return []
    const branches = verifiedBranches(place, overrides?.get(place.id))
    return branches.length ? branches.map(({ label, coord, address }) => ({
      id: place.id, name: branchTitle(place.name, label), coord, address, branchLabel: label,
    })) : [{ id: place.id, name: place.name, coord: place.coord }]
  })
}

export function mapCandidates(catalog: Catalog, guideId: string | null, routeId: string | null) {
  const guide = guideId ? catalog.guideById.get(guideId) : undefined
  const route = catalog.routes.find((item) => item.id === routeId)
  const places = route
    ? route.placeIds.flatMap((id) => {
      const place = catalog.placeById.get(id)
      return place ? [place] : []
    })
    : guide ? catalog.related.get(guide.id) ?? [] : catalog.places
  return { places, title: route?.title ?? guide?.title, kind: route ? 'route' : guide ? 'guide' : undefined }
}

// 可修改参数：在当前地图像素视野内合并相距较近的标记。
const GROUP_RADIUS = 38
export function groupPoints<T extends MapPoint>(points: T[], project: (coord: Coord) => { x: number; y: number }, radius = GROUP_RADIUS) {
  const groups: { x: number; y: number; points: T[] }[] = []
  for (const point of points) {
    const { x, y } = project(point.coord)
    const group = groups.find((candidate) => Math.hypot(x - candidate.x, y - candidate.y) < radius)
    if (group) group.points.push(point)
    else groups.push({ x, y, points: [point] })
  }
  return groups.map((group) => group.points)
}

export function straightDistance(a: Coord, b: Coord) {
  // 地点与当前位置均为高德坐标。垂直高度与道路绕行不计入。
  const radians = (degrees: number) => degrees * Math.PI / 180
  const latA = radians(a[1])
  const latB = radians(b[1])
  const halfAngle = Math.sin((latB - latA) / 2) ** 2 +
    Math.cos(latA) * Math.cos(latB) * Math.sin(radians(b[0] - a[0]) / 2) ** 2
  const meters = 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(halfAngle)))
  return meters < 1000 ? Math.round(meters) + ' 米' : (meters / 1000).toFixed(1) + ' 公里'
}
