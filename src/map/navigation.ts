type NavigationPlace = {
  status: 'pending' | 'verified'
  coord: readonly [longitude: number, latitude: number] | null
}

export function canNavigate(place: NavigationPlace): boolean {
  // 即使数据意外带有坐标，待核对地点也不能用于导航。
  if (place.status !== 'verified' || place.coord === null) return false

  const [longitude, latitude] = place.coord
  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    Math.abs(longitude) <= 180 &&
    Math.abs(latitude) <= 90
  )
}

export function navigationLinks(place: NavigationPlace & { name: string }) {
  if (!canNavigate(place) || !place.coord) return null
  const coords = place.coord
  const url = (openApp: boolean) => 'https://uri.amap.com/navigation?' + new URLSearchParams({
    to: [...coords, place.name].join(','),
    mode: 'walk', coordinate: 'gaode', callnative: openApp ? '1' : '0',
  })
  return { app: url(true), web: url(false) }
}
