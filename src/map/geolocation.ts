import type { AmapSdk, Coord } from './sdkTypes'

// 可修改参数：单次定位时限。不使用 IP 回退，保证拒绝浏览器定位后不再尝试其他来源。
const TIMEOUT_MS = 9000

export function locateOnce(sdk: AmapSdk): Promise<Coord> {
  return new Promise((resolve, reject) => {
    let done = false
    const finish = (coord?: Coord) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      if (coord) resolve(coord)
      else reject(new Error('定位未完成。请检查定位权限或稍后重试，地点列表仍可浏览。'))
    }
    const timer = window.setTimeout(() => finish(), TIMEOUT_MS + 1000)
    try {
      sdk.plugin(['AMap.Geolocation'], () => {
        if (done) return
        try {
          const location = new sdk.Geolocation({
            convert: true, timeout: TIMEOUT_MS, noIpLocate: 3,
            showButton: false, showCircle: false, showMarker: false,
            panToLocation: false, zoomToAccuracy: false, getCityWhenFail: false, needAddress: false,
          })
          location.getCurrentPosition((status, result) => {
            const pos = result?.position
            if (status !== 'complete' || !pos) return finish()
            const lng = 'getLng' in pos ? pos.getLng() : pos.lng
            const lat = 'getLat' in pos ? pos.getLat() : pos.lat
            finish(Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90
              ? [lng, lat] : undefined)
          })
        } catch { finish() }
      })
    } catch { finish() }
  })
}
