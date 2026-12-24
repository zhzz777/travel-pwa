// 分类筛选与高德 DOM 标记共用同一套 24px 线条图标。
export const symbols = {
  food: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 21V3q-5 2-5 11h5',
  cafe: 'M3 8h14v5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM17 9h2a3 3 0 0 1 0 6h-2M3 21h16M7 3v2m5-2v2',
  stay: 'M3 5v15M3 16h18v4m0-4v-4a3 3 0 0 0-3-3h-6v7M3 13h9M8 9a1.6 1.6 0 1 1-3.2 0A1.6 1.6 0 1 1 8 9',
  sight: 'M2 19 9 6l4 7 3-5 6 11zM6 12l3 1 2-2M20 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  photo: 'M3 7h5l2-3h4l2 3h5v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  shop: 'M5 7h14l2 14H3zM9 10V6a3 3 0 1 1 6 0v4',
  transit: 'M5 18V6q0-3 3-3h8q3 0 3 3v12zM5 12h14M7 18v3m10-3v3M8 15h.2M16 15h.2',
  play: 'm12 2 3 7 7 .7-5 5 1.5 7-6.5-3.5-6.5 3.5 1.5-7-5-5L9 9z',
}

export function markerIcon(category: keyof typeof symbols) {
  const ns = 'http://www.w3.org/2000/svg'
  const icon = document.createElementNS(ns, 'svg')
  icon.setAttribute('viewBox', '0 0 24 24')
  icon.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', symbols[category])
  icon.append(path)
  return icon
}
