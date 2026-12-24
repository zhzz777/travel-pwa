import { useOnline } from '../app/network'
import type { RefObject } from 'react'
import { useEffect, useRef, useState } from 'react'
import { loadAmapSdk, mapConfig } from '../map/loader'
import { groupPoints } from '../map/placeMap'
import type { MapSession } from '../map/placeMap'
import { pinKey, QINGDAO_MAP_CENTER } from '../map/pendingMap'
import type { MapPin } from '../map/pendingMap'
import { locateOnce } from '../map/geolocation'
import type { AmapMap, AmapSdk, Coord } from '../map/sdkTypes'

// 可修改参数：青岛默认视野、单点聚焦级别、边距和聚合按钮放大上限。
const CITY_ZOOM = 11
const POINT_ZOOM = 15
const PADDING = [48, 36, 48, 36]
const MAX_GROUP_ZOOM = 18
// 可修改参数：为低缩放级别下的地名留出空间，街区视野内再拆开标记。
const CITY_LABEL_GAP = 104
const STREET_LABEL_GAP = 52

type Runtime = { map: AmapMap; sdk: AmapSdk }

function makeMarker(sdk: AmapSdk, group: MapPin[], onSelect: () => void) {
  const first = group[0]
  const kind = first.preview?.kind
  const icon = document.createElement('button')
  icon.type = 'button'
  icon.className = group.length > 1 ? 'travel-marker travel-marker-group' : 'travel-marker'
  if (kind) icon.classList.add(`travel-marker-${kind}`)
  const count = kind === 'area' || kind === 'city' ? (first.preview?.placeIds.length ?? 0) : group.length
  icon.textContent = kind === 'city' ? `待定位 ${count}` : kind === 'area' ? `${first.name} · ${count}`
    : group.length > 1 ? `${count} 处地点` : kind === 'candidate' && first.preview?.address?.includes('参考') ? first.name + ' · 参考' : first.name
  const label = kind === 'city' ? `${first.name} · ${count} 个地点`
    : kind === 'area' ? `片区：${first.name} · ${count} 个待核对地点`
    : group.length > 1 ? `查看 ${count} 个相邻${kind === 'candidate' ? '候选位置' : '地点'}`
    : (kind === 'candidate' ? '候选位置：' : '地图标记：') + first.name
  icon.setAttribute('aria-label', label)
  icon.addEventListener('click', onSelect)
  return {
    marker: new sdk.Marker({ position: first.coord, title: first.name, content: icon, anchor: 'center' }),
    removeHandler: () => icon.removeEventListener('click', onSelect),
  }
}

export function TravelMap({ points, onSelect, onLocation, position, session, wasOpened, onOpen }: {
  points: MapPin[]
  onSelect: (ids: string[]) => void
  onLocation: (position: Coord | null) => void
  position: Coord | null
  session: RefObject<MapSession>
  wasOpened: boolean
  onOpen: () => void
}) {
  const config = mapConfig()
  const container = useRef<HTMLDivElement>(null)
  const activeRuntime = useRef<Runtime>(null)
  const detachOverlay = useRef<(() => void) | null>(null)
  const [runtime, setRuntime] = useState<Runtime>()
  const [attempt, setAttempt] = useState(() => wasOpened ? 1 : 0)
  const [error, setError] = useState('')
  const [locating, setLocating] = useState(false)
  const [locationMessage, setLocationMessage] = useState('')
  const online = useOnline()

  useEffect(() => {
    if (config.state !== 'ready' || attempt === 0) return
    let cancelled = false
    loadAmapSdk().then((sdk) => {
      if (cancelled || !container.current) return
      const map = new sdk.Map(container.current, { center: QINGDAO_MAP_CENTER, zoom: CITY_ZOOM, viewMode: '2D', resizeEnable: true })
      const instance = { map, sdk }
      activeRuntime.current = instance
      setRuntime(instance)
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : '无法加载地图。')
    })
    return () => {
      cancelled = true
      const instance = activeRuntime.current
      activeRuntime.current = null
      detachOverlay.current?.()
      instance?.map.destroy()
    }
  }, [attempt, config.state])

  useEffect(() => {
    if (!runtime || runtime !== activeRuntime.current) return
    const { sdk, map } = runtime
    let markers: ReturnType<typeof makeMarker>[] = []
    const signature = JSON.stringify(points.map((point) => [pinKey(point), point.coord]))
    const clear = () => {
      if (markers.length) map.remove(markers.map(({ marker }) => marker))
      markers.forEach(({ removeHandler }) => removeHandler())
      markers = []
    }
    const remember = () => {
      try {
        const center = map.getCenter()
        const zoom = map.getZoom()
        const coord: Coord = [center.getLng(), center.getLat()]
        if (coord.every(Number.isFinite) && Number.isFinite(zoom)) session.current.viewport = { signature, center: coord, zoom }
      } catch {
        // 高德在切换页面或视野尚未稳定时可能读不到中心，沿用最近一次有效视野。
      }
    }
    const redraw = () => {
      if (runtime !== activeRuntime.current) return
      const pixels = new Map<Coord, { x: number; y: number }>()
      try {
        for (const { coord } of points) {
          const pos = map.lngLatToContainer(coord)
          if (!Number.isFinite(pos.getX()) || !Number.isFinite(pos.getY())) return
          pixels.set(coord, { x: pos.getX(), y: pos.getY() })
        }
      } catch {
        // 等视野恢复后，由高德下一次完成或移动事件重绘标记。
        return
      }
      clear()
      const project = (coord: Coord) => pixels.get(coord)!
      const gap = map.getZoom() < 15 ? CITY_LABEL_GAP : STREET_LABEL_GAP
      // 分开聚合已核对与候选点，片区和城市目录保留独立入口。
      const groups = [
        ...groupPoints(points.filter((point) => !point.preview), project, gap),
        ...groupPoints(points.filter((point) => point.preview?.kind === 'candidate'), project, gap),
        ...points.filter((point) => point.preview?.kind === 'area' || point.preview?.kind === 'city').map((point) => [point]),
      ]
      markers = groups.map((group) => makeMarker(sdk, group, () => {
        onSelect(group.map(pinKey))
        if (group.length > 1 && map.getZoom() < MAX_GROUP_ZOOM) {
          const center = group[0].coord
          map.setZoomAndCenter(Math.min(MAX_GROUP_ZOOM, map.getZoom() + 2), center, true)
        }
      }))
      if (markers.length) map.add(markers.map(({ marker }) => marker))
      remember()
    }
    const saved = session.current.viewport
    if (saved?.signature === signature) {
      map.setZoomAndCenter(saved.zoom, saved.center, true)
    } else if (points.length === 1) {
      map.setZoomAndCenter(points[0].preview?.kind === 'city' ? CITY_ZOOM : POINT_ZOOM, points[0].coord, true)
    } else if (points.length > 1) {
      // 先用真实标记计算适配范围，再按当前像素距离生成聚合标记。
      const fit = points.map((point) => new sdk.Marker({
        position: point.coord, content: document.createElement('span'), anchor: 'center',
      }))
      map.add(fit)
      try {
        map.setFitView(fit, true, PADDING, POINT_ZOOM)
      } finally {
        map.remove(fit)
      }
    }
    redraw()
    map.on('moveend', redraw)
    map.on('zoomend', redraw)
    map.on('complete', redraw)
    const detach = () => {
      if (detachOverlay.current !== detach) return
      detachOverlay.current = null
      map.off('moveend', redraw)
      map.off('zoomend', redraw)
      map.off('complete', redraw)
      clear()
    }
    detachOverlay.current = detach
    return detach
  }, [runtime, points, onSelect, session])

  useEffect(() => {
    if (!runtime || runtime !== activeRuntime.current || !position) return
    const icon = document.createElement('span')
    icon.className = 'travel-current-location'
    icon.setAttribute('aria-label', '我的位置')
    const marker = new runtime.sdk.Marker({ position, content: icon, anchor: 'center', title: '我的位置' })
    runtime.map.add(marker)
    return () => {
      if (activeRuntime.current === runtime) runtime.map.remove(marker)
    }
  }, [runtime, position])

  async function locate() {
    if (!runtime || locating || !online) return
    setLocating(true)
    setLocationMessage('')
    onLocation(null)
    try {
      const coord = await locateOnce(runtime.sdk)
      if (activeRuntime.current !== runtime) return
      onLocation(coord)
      setLocationMessage('已定位。地点距离按直线估算。')
      runtime.map.setZoomAndCenter(POINT_ZOOM, coord, true)
    } catch (reason) {
      if (activeRuntime.current === runtime) setLocationMessage(reason instanceof Error ? reason.message : '无法定位。')
    } finally {
      if (activeRuntime.current === runtime) setLocating(false)
    }
  }

  if (config.state !== 'ready') return <p className="source-note">
    {config.state === 'invalid' ? '高德配置未通过检查，可继续浏览地点列表。' : '高德地图尚未配置，可继续浏览地点列表。'}
  </p>
  return <section className="article-block" aria-label="高德地图">
    {!online && <p role="status" className="source-note">当前离线，地图和定位可能不可用。已导入的地点及攻略仍可浏览。</p>}
    {attempt > 0 && <div ref={container} className="map-frame amap-preview" hidden={Boolean(error)} />}
    {error && <p role="alert" className="source-note">{error}</p>}
    {attempt > 0 && !runtime && !error && <p role="status">正在连接高德地图…</p>}
    {(!attempt || error) && <button type="button" className="button secondary" disabled={!online}
      onClick={() => { setError(''); onOpen(); setAttempt(attempt + 1) }}>
      {error ? '重试高德地图' : '加载高德底图'}
    </button>}
    {runtime && <div className="map-status-line">
      <button type="button" className="button secondary" disabled={locating || !online} onClick={locate}>
        {locating ? '定位中…' : '定位我'}
      </button>
      <span>{new Set(points.filter((point) => !point.preview).map(({ id }) => id)).size} 个已核对地点</span>
      {points.some((point) => point.preview) && <span>
        {points.filter((point) => point.preview?.kind === 'candidate').length} 个候选位置 · {points.filter((point) => point.preview?.kind === 'area').length} 个片区
        {points.map((point) => point.preview?.kind === 'city' && ` · ${point.preview.placeIds.length} 个待定位地点`)}
      </span>}
    </div>}
    {locationMessage && <p role="status" className="source-note">{locationMessage}</p>}
  </section>
}
