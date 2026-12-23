import { loadAmapSdk, mapConfig } from './loader'
import type { LocationCandidate } from '../data/locationOverrides'
import { qingdaoCoord } from '../data/schema'

type PointOfInterest = {
  name?: string
  address?: string
  adname?: string
  location?: { lng: number; lat: number }
}
type SearchResult = { poiList?: { pois?: PointOfInterest[] } }
type AMapPoiClient = {
  plugin(names: string[], ready: () => void): void
  PlaceSearch: new (options: { city: string; citylimit: boolean; pageSize: number }) => {
    search(query: string, callback: (status: string, result: SearchResult | string) => void): void
  }
}

// 可修改参数：青岛行政区划、每页候选数量和等待时间。地点搜索仅在用户提交后发起。
const SEARCH_OPTIONS = { city: '370200', citylimit: true, pageSize: 10 }
const SEARCH_TIMEOUT_MS = 10000
const amap = () => (window as Window & { AMap?: AMapPoiClient }).AMap
export const hasPoiSearch = () => typeof amap()?.plugin === 'function' || mapConfig().state === 'ready'

export async function searchQingdaoPlaces(text: string): Promise<LocationCandidate[]> {
  if (!amap()) await loadAmapSdk()
  const client = amap()
  const query = text.trim()
  if (!client || !query) return Promise.reject(new Error('高德地点搜索尚未连接，或未填写搜索词。'))
  return new Promise((resolve, reject) => {
    let ended = false
    const finish = (error: string | null, results: LocationCandidate[] = []) => {
      if (ended) return
      ended = true
      clearTimeout(timer)
      if (error) reject(new Error(error))
      else resolve(results)
    }
    const timer = window.setTimeout(() => finish('高德搜索超时，请重试。'), SEARCH_TIMEOUT_MS)
    try {
      client.plugin(['AMap.PlaceSearch'], () => {
        if (ended) return
        try {
          new client.PlaceSearch(SEARCH_OPTIONS).search(query, (status, response) => {
            if (status === 'no_data') return finish(null)
            if (status !== 'complete' || typeof response === 'string' || !response) {
              return finish('高德暂时无法返回结果，请重试。')
            }
            const matches = (response.poiList?.pois ?? []).flatMap((poi) => {
              const coord = qingdaoCoord.safeParse([poi.location?.lng, poi.location?.lat])
              const poiName = typeof poi.name === 'string' ? poi.name.trim() : ''
              const address = [poi.adname, poi.address].filter((part) => typeof part === 'string' && part.trim()).join(' ')
              return coord.success && poiName ? [{ poiName, coord: coord.data, address: address || poiName }] : []
            })
            finish(null, matches)
          })
        } catch {
          finish('高德地点搜索未能启动，请重试。')
        }
      })
    } catch {
      finish('高德地点搜索未能启动，请重试。')
    }
  })
}

export function candidateMarker(candidate: LocationCandidate) {
  return 'https://uri.amap.com/marker?' + new URLSearchParams({
    position: candidate.coord.join(','), name: candidate.poiName, coordinate: 'gaode', callnative: '0',
  })
}
