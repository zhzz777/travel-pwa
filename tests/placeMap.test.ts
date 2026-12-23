import { expect, it } from 'vitest'
import { getMapPoints, groupPoints, selectPlaces, straightDistance } from '../src/map/placeMap'
import { navigationLinks } from '../src/map/navigation'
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
