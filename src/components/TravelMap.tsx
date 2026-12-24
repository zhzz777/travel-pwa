import { markerIcon } from './symbols'
import { Icon } from './Icon'
import { useOnline } from '../app/network'
import type { RefObject } from 'react'
import { useEffect, useRef, useState } from 'react'
import { loadAmapSdk, mapConfig } from '../map/loader'
import { categoryLabel } from '../data/catalog'
import type { MapSession } from '../map/placeMap'
import { pinKey, QINGDAO_MAP_CENTER } from '../map/pendingMap'
import type { MapPin } from '../map/pendingMap'
import { locateOnce } from '../map/geolocation'
import type { AmapMap, AmapSdk, Coord } from '../map/sdkTypes'

// 可修改参数：默认展示青岛沿海城区，单点聚焦到街区。
const CITY_ZOOM = 13
const POINT_ZOOM = 16
type Runtime = { map: AmapMap; sdk: AmapSdk; markers: Map<string, ReturnType<typeof makeMarker>> }

function makeMarker(sdk: AmapSdk, group: MapPin[], shift: number, select: (keys: string[]) => void) {
  const first = group[0]
  const kind = first.preview?.kind
  const icon = document.createElement('div')
  icon.className = 'travel-marker'
  icon.dataset.category = first.category ?? ''
  if (kind) icon.classList.add('travel-marker-' + kind)
  const button = document.createElement('button')
  button.type = 'button'
  const badge = document.createElement('b')
  const name = document.createElement('span')
  const directory = kind === 'area' || kind === 'city'
  badge.textContent = directory ? (kind === 'city' ? '待定位' : '片区') : first.category ? categoryLabel[first.category] : '地点'
  name.textContent = directory ? first.name + ' · ' + first.preview?.placeIds.length :
    (kind === 'candidate' ? (first.preview?.address?.includes('参考') ? '参考·' : '候选·') : '') + first.name
  if (!directory && first.category) {
    badge.replaceChildren(markerIcon(first.category))
    button.setAttribute('aria-label', categoryLabel[first.category] + ' · ' + name.textContent)
  }
  button.append(badge, name)
  button.onclick = () => select([pinKey(first)])
  icon.append(button)
  if (group.length > 1) {
    const more = document.createElement('button')
    more.type = 'button'
    more.textContent = '+' + (group.length - 1)
    more.setAttribute('aria-label', '查看附近 ' + group.length + ' 处地点')
    more.onclick = () => select(group.map(pinKey))
    icon.append(more)
  }
  // 点位始终锚定实际坐标，仅让文字气泡向屏幕中央避让。
  const anchor = document.createElement('div')
  anchor.className = 'marker-anchor'
  anchor.dataset.category = icon.dataset.category
  icon.style.left = shift + 'px'
  anchor.append(icon)
  return new sdk.Marker({ position: first.coord, title: first.name, content: anchor, anchor: 'center' })
}

// 直接计算经纬度范围，避免为适配视野临时创建整批高德标记。
function fit(map: AmapMap, points: MapPin[], box: HTMLElement) {
  if (!points.length) return
  const x = points.map(p => p.coord[0])
  const y = points.map(p => p.coord[1])
  const width = Math.max(80, box.clientWidth - 160)
  const toolbar = box.closest('.explore')?.querySelector('.explore-tools')
  const inset = (toolbar?.getBoundingClientRect().bottom ?? 0) - box.getBoundingClientRect().top
  const height = Math.max(24, box.clientHeight - Math.max(300, 2 * (inset + 55)))
  const span = Math.max((Math.max(...x) - Math.min(...x)) / width,
    (Math.max(...y) - Math.min(...y)) / (0.8 * height), 1e-8)
  const zoom = points[0].preview?.kind === 'city' && points.length === 1 ? CITY_ZOOM :
    Math.min(POINT_ZOOM, Math.floor(Math.log2(360 / (256 * span))))
  map.setZoomAndCenter(zoom, [(Math.max(...x) + Math.min(...x))/2, (Math.max(...y) + Math.min(...y))/2], true)
}

export function TravelMap({ scopeKey, overview, points, onSelect, onLocation, position, session, wasOpened, onOpen }: {
  scopeKey: string
  overview: boolean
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
  const scope = useRef<string | undefined>(undefined)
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
      const instance: Runtime = { map, sdk, markers: new Map() }
      scope.current = undefined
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
    const { markers } = runtime
    const signature = scopeKey
    const box = container.current!
    const tools = box.closest('.explore')?.querySelector('.explore-tools')
    const controls = box.parentElement?.querySelector('.map-status-line')
    const shell = box.closest('.explore')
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
    let frame = 0
    const draw = () => {
      frame = 0
      if (runtime !== activeRuntime.current) return
      const groups: { x: number; y: number; shift: number; pins: MapPin[] }[] = []
      const width = box.clientWidth, height = box.clientHeight
      try {
        // 按真实控件边界避让安全区；可修改参数与 CSS 中的标签宽高一致。
        const bounds = box.getBoundingClientRect()
        const controlBox = controls?.getBoundingClientRect()
        const edges = shell ? getComputedStyle(shell) : undefined
        const leftInset = parseFloat(edges?.getPropertyValue('--left') ?? '') || 0
        const rightInset = parseFloat(edges?.getPropertyValue('--right') ?? '') || 0
        const top = Math.min((tools?.getBoundingClientRect().bottom ?? bounds.top) - bounds.top + 47, height / 2)
        const visible = points.map(pin => {
          const pos = map.lngLatToContainer(pin.coord)
          const px = pos.getX(), y = pos.getY()
          const right = controlBox && y > controlBox.top - bounds.top - 4 ? controlBox.left - bounds.left : width - rightInset
          const x = Math.max(leftInset + 81, Math.min(px, right - 81))
          return { pin, x, y, px, shift: Math.round(x - px), right }
        }).filter(({px,y,right}) => px >= leftInset + 5 && px <= right - 5 && y >= top && y < height - 24)
        visible.sort((a,b) => Math.abs(a.shift) - Math.abs(b.shift))
        for (const {pin, x, y, shift} of visible) {
          const near = groups.find(g => Math.abs(x - g.x) < 157 && Math.abs(y - g.y) < 56)
          if (near) near.pins.push(pin)
          else groups.push({ x, y, shift, pins: [pin] })
        }
      } catch {
        return // 底图尚未就绪，等待 complete。
      }
      const keep = new Set<string>()
      const add: ReturnType<typeof makeMarker>[] = []
      for (const {pins, shift} of groups) {
        const key = JSON.stringify([scopeKey, shift, pins[0], pins.map(pinKey)])
        keep.add(key)
        if (markers.has(key)) continue
        const marker = makeMarker(sdk, pins, shift, ids => {
          remember()
          onSelect(ids)
          if (ids.length > 1 && map.getZoom() < 18) map.setZoomAndCenter(Math.min(18, map.getZoom()+2), pins[0].coord, true)
        })
        markers.set(key, marker)
        add.push(marker)
      }
      const remove = []
      for (const [key, marker] of markers) {
        if (keep.has(key)) continue
        remove.push(marker)
        markers.delete(key)
      }
      if (remove.length) map.remove(remove)
      if (add.length) map.add(add)
      remember()
    }
    // 高德可能连续发出移动和缩放结束事件，每帧最多更新一次。
    const redraw = () => { if (!frame) frame = requestAnimationFrame(draw) }
    if (scope.current !== signature && points.length) {
      scope.current = signature
      const saved = session.current.viewport
      if (saved?.signature === signature) map.setZoomAndCenter(saved.zoom, saved.center, true)
      else if (overview && points.length > 1) map.setZoomAndCenter(CITY_ZOOM, [120.35, 36.073], true)
      else fit(map, points, box)
    }
    redraw()
    const resize = new ResizeObserver(redraw)
    resize.observe(box)
    if (tools) resize.observe(tools)
    map.on('moveend', redraw)
    map.on('zoomend', redraw)
    map.on('complete', redraw)
    const detach = () => {
      if (detachOverlay.current !== detach) return
      detachOverlay.current = null
      map.off('moveend', redraw)
      map.off('zoomend', redraw)
      map.off('complete', redraw)
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
    detachOverlay.current = detach
    return detach
  }, [runtime, points, onSelect, session, scopeKey, overview])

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
      <button type="button" className="button secondary" aria-label={locating ? "定位中" : "定位我"} disabled={locating || !online} onClick={locate}>
        <Icon name="locate" />
      </button>
      <button type="button" className="button secondary" aria-label="全览" disabled={!points.length}
        onClick={() => container.current && fit(runtime.map, points, container.current)}><Icon name="expand" /></button>
    </div>}
    {locationMessage && <p role="status" className="source-note">{locationMessage}</p>}
  </section>
}
