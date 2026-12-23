// 可修改参数：全部为虚构演示。x、y 是示意图百分比，不是经纬度。
export const demoCategories = ['全部', '景点', '咖啡', '美食', '住宿', '拍照'] as const

export const demoPlaces = [
  { id: 'demo-bay', name: '示例海湾步道', category: '景点', x: 28, y: 46, text: '沿着示意海岸慢慢走，给看海和拍照留一点时间。' },
  { id: 'demo-cafe', name: '示例海风咖啡', category: '咖啡', x: 46, y: 30, text: '在海岸散步中间停一站，坐下来喝杯咖啡。' },
  { id: 'demo-food', name: '示例港口小馆', category: '美食', x: 17, y: 27, text: '散步后预留一顿午餐的时间。' },
  { id: 'demo-stay', name: '示例海角旅店', category: '住宿', x: 59, y: 14, text: '整理行李后，从住处步行到海岸。' },
  { id: 'demo-photo', name: '示例小岛观景台', category: '拍照', x: 75, y: 61, text: '试试把海岸和小岛一起拍进画面。' },
] as const

export const demoGuide = {
  id: 'demo-coast',
  name: '海岸散步示例',
  text: '上午从步道出发，中途找一间咖啡馆休息。傍晚再回到海边，留一段时间看天色变化。',
}
