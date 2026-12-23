import { demoPlaces } from '../data/demo'
import type { demoCategories } from '../data/demo'

type Category = (typeof demoCategories)[number]
export type MapState = {
  query: string
  category: Category
  view: 'map' | 'list'
  zoom: number
  selectedId: string
  collapsed: boolean
}

// 可修改参数：示意地图的初始视角和缩放范围。
export const initialMapState: MapState = {
  query: '', category: '全部', view: 'map', zoom: 1, selectedId: demoPlaces[0].id, collapsed: false,
}
