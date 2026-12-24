import { useOnline } from '../app/network'
import { useCallback, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { TravelMap } from '../components/TravelMap'
import { ArticleLink, CatalogSearch } from '../components/CatalogControls'
import { LibraryStatusCard } from '../components/LibraryStatus'
import { EmptyState } from '../components/EmptyState'
import { categoryLabel } from '../data/catalog'
import type { Catalog, UserPlaces } from '../data/catalog'
import { byPlanOrder } from '../data/personal'
import type { LibraryStatus } from '../data/db'
import { getMapPoints, mapCandidates, selectPlaces, straightDistance } from '../map/placeMap'
import type { MapSession } from '../map/placeMap'
import type { Coord } from '../map/sdkTypes'
import { pendingMap, pinKey } from '../map/pendingMap'
import type { CandidatePreviews, MapPin } from '../map/pendingMap'

function placePath(id: string, branchLabel?: string) {
  const branch = branchLabel ? '?' + new URLSearchParams({ branch: branchLabel }) : ''
  return '/place/' + encodeURIComponent(id) + branch
}

export function PlacesPage({ library, catalog, user, session, wasOpened, onOpen, showPending, onShowPending, candidatePreviews }: {
  library: LibraryStatus; catalog: Catalog; user?: UserPlaces; session: RefObject<MapSession>; wasOpened: boolean; onOpen: () => void
  showPending: boolean; onShowPending: (value: boolean) => void; candidatePreviews: CandidatePreviews
}) {
  const [params, setParams] = useSearchParams()
  const [selection, setSelection] = useState<string[]>([])
  const navigate = useNavigate()
  const [position, setPosition] = useState<Coord | null>(null)
  const guideId = params.get('guide')
  const routeId = params.get('route')
  const day = params.get('day')
  const planned = user?.plans
  const query = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const review = params.get('review') ?? ''
  const online = useOnline()
  const view = params.get('view') === 'list' ? 'list' : 'map'

  // 一份筛选结果供列表、地图和选中卡片使用。
  const { places, points, scope, confirmed } = useMemo(() => {
    const scope = day ? {
      title: day + ' 行程',
      places: (planned ?? []).filter((entry) => entry.date === day).sort(byPlanOrder).flatMap((entry) => {
        const place = catalog.placeById.get(entry.placeId)
        return place ? [place] : []
      }),
    } : mapCandidates(catalog, guideId, routeId)
    const places = selectPlaces(scope.places, { query, category, review }, catalog.overrideById)
    return { scope, places, points: getMapPoints(places, catalog.overrideById), confirmed: getMapPoints(scope.places).length }
  }, [catalog, guideId, routeId, day, planned, query, category, review])
  const preview = useMemo(() => online && view === 'map' && showPending ? pendingMap(places, candidatePreviews)
    : undefined, [online, view, showPending, places, candidatePreviews])
  const pins = useMemo<MapPin[]>(() => preview ? [...points, ...preview.pins] : points, [points, preview])
  const selectPins = useCallback((keys: string[]) => {
    const point = keys.length === 1 ? pins.find((pin) => pinKey(pin) === keys[0]) : undefined
    if (point && (!point.preview || point.preview.kind === 'candidate')) {
      // 单个地点直接打开原攻略详情，并保留筛选条件和返回地图的历史。
      void navigate(placePath(point.id, point.branchLabel), { state: { fromPage: true } })
    } else setSelection(keys)
  }, [navigate, pins])
  const unlocated = preview?.unlocated ?? []
  const unlocatedIds = new Set(unlocated.map(({ id }) => id))
  const listed = places.filter(({ id }) => !unlocatedIds.has(id))
  const renamed = catalog.places.filter((place) => {
    const override = catalog.overrideById.get(place.id)
    return override && override.originalName !== place.name
  }).length
  const selected = pins.filter((point) => selection.includes(pinKey(point)))
  const first = selected[0]
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const clearScope = () => {
    const next = new URLSearchParams(params)
    next.delete('guide')
    next.delete('route')
    next.delete('day')
    setSelection([])
    setParams(next, { replace: true })
  }
  return <section className="catalog-page">
    <div className="page-heading">
      <h1>地点地图</h1>
      <button className="button secondary" disabled={!online} onClick={() => setFilter('view', view === 'map' ? 'list' : '')}>
        {!online ? '离线地点列表' : view === 'map' ? '切换列表' : '返回地图'}
      </button>
    </div>
    {scope.title && <div className="guide-filter"><span>来自《{scope.title}》</span>
      <button className="button secondary" onClick={clearScope}>查看全部</button></div>}
    <CatalogSearch label="搜索地点" value={query} change={(value) => setFilter('q', value)} />
    <div className="categories" role="group" aria-label="地点分类">
      <button aria-pressed={!category} onClick={() => setFilter('category', '')}>全部</button>
      {Object.entries(categoryLabel).map(([id, name]) => <button key={id}
        aria-pressed={category === id} onClick={() => setFilter('category', id)}>{name}</button>)}
    </div>
    <div className="categories" role="group" aria-label="核对状态">
      <button aria-pressed={!review} onClick={() => setFilter('review', '')}>全部状态</button>
      <button aria-pressed={review === 'pending'} onClick={() => setFilter('review', 'pending')}>待核对 {scope.places.length - confirmed}</button>
      <button aria-pressed={review === 'verified'} onClick={() => setFilter('review', 'verified')}>已核对 {confirmed}</button>
    </div>
    {(renamed > 0 || catalog.missingLocationOverrides.length > 0) && <p className="source-note" role="status">
      需要重新核对的位置：改名 {renamed} 处，已移除 {catalog.missingLocationOverrides.length} 处。
    </p>}
    {online && view === 'map' && <>
      <label className="pending-map-switch">
        <input type="checkbox" role="switch" checked={showPending} onChange={(event) => {
          setSelection([])
          onShowPending(event.target.checked)
        }} />
        显示待核对地点
      </label>
      {showPending && <div className="pending-map-legend">
        <span><b className="legend-verified" aria-hidden="true">●</b> 已核对</span>
        <span><b className="legend-candidate" aria-hidden="true">○</b> 候选位置</span>
        <span><b className="legend-area" aria-hidden="true">▣</b> 片区参考</span>
        <span><b className="legend-city" aria-hidden="true">▪</b> 待定位目录</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">片区参考点 © OpenStreetMap</a>
      </div>}
      <div className="map-with-selection">
      <TravelMap points={pins} onSelect={selectPins} position={position} onLocation={setPosition}
        session={session} wasOpened={wasOpened || confirmed > 0} onOpen={onOpen} />
      {first && <section className="map-selection" aria-label="地图地点卡">
        <div className="page-heading">
          <h2>{selected.length > 1 ? '相邻地点' : first.preview?.kind === 'area' ? `${first.name}片区` : first.name}</h2>
          <button className="button secondary" onClick={() => setSelection([])}>收起地点卡</button>
        </div>
        {first.preview && <p className="source-note">{first.preview.kind === 'city'
          ? '点地点名查看照片和攻略。'
          : first.preview.kind === 'area' ? '片区参考点，列表内地点的具体位置待核对。' : '候选位置，核对后可导航。'}</p>}
        <ul className="place-list">{selected.flatMap((point) => (point.preview?.placeIds ?? [point.id]).map((id) => {
          const place = catalog.placeById.get(id)
          return place && <li key={JSON.stringify([id, point.branchLabel])}>
            <ArticleLink to={placePath(id, point.branchLabel)}
              title={point.branchLabel ? point.name : place.name}
              subtitle={[point.preview?.address ?? point.address ?? place.address, position && !point.preview ? '直线距离约 ' + straightDistance(position, point.coord) : '']
                .filter(Boolean).join(' · ')} />
          </li>
        }))}</ul>
      </section>}
      </div>
      {places.length > 0 && <div className="categories" aria-label="地图地点快捷入口">
        {places.map((place) => <Link className="button secondary" key={place.id}
          to={placePath(place.id)} state={{ fromPage: true }}>{place.name}</Link>)}
      </div>}
      {pins.length === 0 && <p className="source-note">
        当前筛选下没有已核对的地图标记，可以先从下面的列表查看详情。
      </p>}
    </>}
    {listed.length > 0 && <section className="article-block place-results">
      <h2>{pins.length ? '地点列表' : '待核对地点'}</h2>
      <ul className="place-list">{listed.map((place, index) => <li key={place.id + ':' + index}>
        <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={place.name}
          subtitle={categoryLabel[place.category] + (place.status === 'pending' ? ' · 位置待核对' :
            ' · ' + place.address + (position ? ' · 直线距离约 ' + straightDistance(position, place.coord) : ''))} />
      </li>)}</ul>
    </section>}
    {unlocated.length > 0 && <section className="article-block" aria-label="待定位地点">
      <h2>待定位地点</h2>
      <p className="source-note">点地点名查看攻略与照片。</p>
      <ul className="place-list">{unlocated.map((place) => <li key={place.id}>
        <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={place.name} subtitle={categoryLabel[place.category]} />
      </li>)}</ul>
    </section>}
    {!places.length && <EmptyState icon="search" title="没有匹配的地点" text="试试其他关键词或分类。" action={null} />}
    <details className="data-details">
      <summary>查看导入记录</summary>
      <LibraryStatusCard library={library} preview />
    </details>
    <Link to="/import" className="button secondary">更新攻略</Link>
  </section>
}
