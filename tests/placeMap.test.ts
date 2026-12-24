import { expect, it } from 'vitest'
import { getMapPoints, groupPoints, selectPlaces, straightDistance } from '../src/map/placeMap'
import { navigationLinks } from '../src/map/navigation'
import { pendingMap, pinKey } from '../src/map/pendingMap'
import type { LocationCandidate } from '../src/data/locationOverrides'
import type { LocationOverride } from '../src/data/db'
import type { Place } from '../src/data/schema'

const verified: Place = {
  id: 'confirmed', name: '测试已核对', category: 'sight', summary: '', address: '测试街 1 号',
  status: 'verified', coord: [120.35, 36.05], checkedAt: '2026-12-23', guideIds: [], photoIds: [],
}
const pending: Place = {
  ...verified, id: 'pending', name: '测试待核对', status: 'pending', coord: null, checkedAt: null,
}

it('筛选结果可同时包含待核对点，地图数据只包含已核对点', () => {
  const places = selectPlaces([verified, pending], { query: '测试', category: 'sight', review: '' })
  expect(places.map((place) => place.id)).toEqual(['confirmed', 'pending'])
  expect(getMapPoints(places)).toEqual([{ id: verified.id, name: verified.name, coord: verified.coord }])
  expect(getMapPoints(selectPlaces(places, { query: '', category: '', review: 'pending' }))).toEqual([])
})

it('密集标记聚合时保留每个地点的 ID', () => {
  const points = getMapPoints([
    verified,
    { ...verified, id: 'near', coord: [120.36, 36.05] },
    { ...verified, id: 'far', coord: [120.5, 36.05] },
  ])
  expect(groupPoints(points, ([lng, lat]) => ({ x: lng * 1000, y: lat * 1000 }))
    .map((group) => group.map((point) => point.id))).toEqual([['confirmed', 'near'], ['far']])
})

it('同一攻略可按分店名称搜索，地图标记各自保留分店与地址', () => {
  const place = { ...verified, name: '测试店（旧描述）' }
  const override: LocationOverride = {
    cityId: 'qingdao', placeId: place.id, originalName: place.name, poiName: '测试店',
    address: place.address, coord: place.coord, checkedAt: place.checkedAt, branchLabel: '西门店',
    branches: [{ label: '东门店', address: '东路 2 号', coord: [120.55, 36.16] }],
  }
  const overrides = new Map([[place.id, override]])
  expect(selectPlaces([place], { query: '东门店', category: '', review: '' }, overrides)).toEqual([place])
  const points = getMapPoints([place], overrides)
  expect(points.map(({ name, address }) => [name, address])).toEqual([
    ['测试店（西门店）', place.address], ['测试店（东门店）', '东路 2 号'],
  ])
  expect(new Set(points.map(pinKey)).size).toBe(2)
  expect(getMapPoints([{ ...place, name: '另一家店' }], overrides)).toHaveLength(1)
})

it('导航链接只编码一次并区分打开 App 和网页', () => {
  const urls = navigationLinks({ ...verified, name: '测试 & 海边' })
  expect(urls).not.toBeNull()
  const app = new URL(urls!.app)
  const web = new URL(urls!.web)
  expect(app.searchParams.get('to')).toBe('120.35,36.05,测试 & 海边')
  expect(web.searchParams.get('to')).toBe(app.searchParams.get('to'))
  expect(app.searchParams.get('callnative')).toBe('1')
  expect(web.searchParams.get('callnative')).toBe('0')
  expect(web.searchParams.get('coordinate')).toBe('gaode')
  expect(web.searchParams.has('from')).toBe(false)
  expect(navigationLinks(pending)).toBeNull()
})

it('直线距离可显示近距离及千米', () => {
  expect(straightDistance([120.35, 36.05], [120.35, 36.05])).toBe('0 米')
  expect(straightDistance([120.35, 36.05], [120.35, 36.06])).toBe('1.1 公里')
})

it('候选预览覆盖同一地点的片区参考，片区会保留所有匹配的地点', () => {
  const places: Place[] = [verified, { ...pending, name: '台东测试店' },
    { ...pending, id: 'nearby', address: '台东三路 1 号' }, { ...pending, id: 'third', name: '台东测试民宿' }]
  const candidate: LocationCandidate = { coord: [120.368, 36.075], address: '候选街 1 号', poiName: '候选店' }
  const result = pendingMap(places, new Map([[pending.id, candidate], [verified.id, candidate]]))
  expect(result.pins.map((point) => point.preview)).toEqual([
    { kind: 'candidate', placeIds: [pending.id], address: candidate.address },
    { kind: 'area', placeIds: ['nearby', 'third'] },
  ])
  expect(getMapPoints(places)).toHaveLength(1)
  expect(navigationLinks(places[1])).toBeNull()
  expect(pinKey(result.pins[0])).not.toEqual(pinKey({ ...result.pins[0], preview: undefined }))
})

it('冲突片区、仅见于攻略正文的地名和越界候选共用城市目录入口', () => {
  const places: Place[] = [{ ...pending, name: '台东测试店', address: '李村测试街' },
    { ...pending, id: 'summary', summary: '可从信号山出发' }]
  const invalid: LocationCandidate = { coord: [0, 0], address: '越界候选', poiName: '候选店' }
  const result = pendingMap(places, new Map([[pending.id, invalid]]))
  expect(result.unlocated).toEqual(places)
  expect(result.pins).toHaveLength(1)
  expect(result.pins[0].preview).toEqual({ kind: 'city', placeIds: [pending.id, 'summary'] })
  expect(getMapPoints(places)).toEqual([])
  expect(navigationLinks(places[0])).toBeNull()
})
