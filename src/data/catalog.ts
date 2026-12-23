import { mergeLocation } from './locationOverrides'
import { CITY_ID, db } from './db'
import type { Place } from './schema'

export async function readCatalog(batchId: string, database = db) {
  const { guides, sections, places, routes, locationOverrides } = database
  // 只取文本和关系，照片按 ID 单独读取。
  return database.transaction('r', [guides, sections, places, routes, locationOverrides], async () => {
    const [guideRows, sectionRows, importedPlaces, routeRows, overrides] = await Promise.all([
      guides.where('batchId').equals(batchId).toArray(),
      sections.where('batchId').equals(batchId).toArray(),
      places.where('batchId').equals(batchId).toArray(),
      routes.where('batchId').equals(batchId).toArray(),
      locationOverrides.where('cityId').equals(CITY_ID).toArray(),
    ])
    const overrideById = new Map(overrides.map((item) => [item.placeId, item]))
    const originalById = new Map(importedPlaces.map((item) => [item.id, item]))
    const placeRows = importedPlaces.map((place) => ({ ...mergeLocation(place, overrideById.get(place.id)), batchId: place.batchId }))
    const missingLocationOverrides = overrides.filter((item) => !originalById.has(item.placeId))
    const related = new Map<string, typeof placeRows>()
    for (const place of placeRows) {
      for (const id of new Set(place.guideIds)) {
        const group = related.get(id) ?? []
        group.push(place)
        related.set(id, group)
      }
    }
    return {
      batchId, guides: guideRows, places: placeRows, routes: routeRows, related, overrideById, missingLocationOverrides,
      sections: sectionRows.sort((a, b) => a.order - b.order),
      guideById: new Map(guideRows.map((guide) => [guide.id, guide])),
      placeById: new Map(placeRows.map((place) => [place.id, place])),
    }
  })
}

export type Catalog = Awaited<ReturnType<typeof readCatalog>>
export const categoryLabel: Record<Place['category'], string> = {
  food: '美食', cafe: '咖啡', sight: '景点', photo: '拍照',
  stay: '住宿', shop: '逛店', transit: '公交', play: '游玩',
}
export function matchesSearch(query: string, ...fields: string[]) {
  const corpus = fields.join(' ').normalize('NFKC').toLowerCase()
  return query.normalize('NFKC').trim().toLowerCase().split(/\s+/).every((term) => corpus.includes(term))
}

export function getRoutePlaces(catalog: Catalog, ids: string[]) {
  // 保留原路线顺序，不用地点表的默认顺序。
  return ids.flatMap((id) => {
    const place = catalog.placeById.get(id)
    return place ? [place] : []
  })
}

export { addPlaceToPlan, readUserPlaces, toggleSaved } from './personal'
export type { UserPlaces } from './personal'
