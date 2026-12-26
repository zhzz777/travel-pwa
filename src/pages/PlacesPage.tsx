import { Icon } from '../components/Icon'
import { useOnline } from '../app/network'
import { useCallback, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { DayOverview } from '../components/DayOverview'
import { mapConfig } from '../map/loader'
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
  const location = useLocation()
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
      places: (planned ?? []).filter((entry) => entry.date === day && !entry.tentative && !entry.skipped).sort(byPlanOrder).flatMap((entry) => {
        const place = catalog.placeById.get(entry.placeId)
        return place ? [place] : []
      }),
    } : mapCandidates(catalog, guideId, routeId)
    const places = selectPlaces(scope.places, { query, category, review }, catalog.overrideById)
    return { scope, places, points: getMapPoints(places, catalog.overrideById), confirmed: getMapPoints(scope.places).length }
  }, [catalog, guideId, routeId, day, planned, query, category, review])
  const preview = useMemo(() => online && view === 'map' && showPending ? pendingMap(places, candidatePreviews)
    : undefined, [online, view, showPending, places, candidatePreviews])
  const pins = useMemo<MapPin[]>(() => (preview ? [...points, ...preview.pins] : points)
    .map((point: MapPin) => {
      const number = day && !point.preview ? scope.places.findIndex(p => p.id === point.id) + 1 : 0
      return { ...point, name: number ? number + ' · ' + point.name : point.name,
        category: catalog.placeById.get(point.id)?.category }
    }), [points, preview, catalog, day, scope])
  const selectPins = useCallback((keys: string[]) => {
    const point = keys.length === 1 ? pins.find((pin) => pinKey(pin) === keys[0]) : undefined
    if (point && (!point.preview || point.preview.kind === 'candidate')) {
      // 单个地点直接打开原攻略详情，并保留筛选条件和返回地图的历史。
      void navigate(placePath(point.id, point.branchLabel), { state: { fromPage: true, background: location } })
    } else setSelection(keys)
  }, [navigate, pins, location])
  const renamed = catalog.places.filter((place) => {
    const override = catalog.overrideById.get(place.id)
    return override && override.originalName !== place.name
  }).length
  const selected = pins.filter((point) => selection.includes(pinKey(point)))
  const first = selected[0]
  const setFilter = (key: string, value: string) => {
    setSelection([])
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
  const overview = day && (!online || mapConfig().state !== 'ready')
  const mapView = online && !overview && view === 'map'
  const scopeKey = JSON.stringify([catalog.batchId, query, category, review, guideId, routeId, day, showPending])
  return <section className={mapView ? 'catalog-page explore' : 'catalog-page'}>
    <div className="explore-tools">
      <div className="explore-search">
        <CatalogSearch label="搜索地点" value={query} change={(value) => setFilter('q', value)} />
        <button className="button secondary" disabled={!online || !!overview} onClick={() => setFilter('view', mapView ? 'list' : '')}>
          <Icon name={mapView ? 'list' : 'map'} width="18" />
          {overview ? '方位图' : !online ? '离线地点列表' : mapView ? '列表' : '地图'}
        </button>
      </div>
      {scope.title && <div className="guide-filter"><span>来自《{scope.title}》</span>
        <button className="button secondary" onClick={clearScope}>查看全部</button></div>}
      <div className="categories" role="group" aria-label="地点分类">
        <button aria-pressed={!category} onClick={() => setFilter('category', '')}>全部</button>
        {Object.entries(categoryLabel).map(([id, name]) => <button key={id} data-category={id}
          aria-pressed={category === id} onClick={() => setFilter('category', id)}><Icon name={id as keyof typeof categoryLabel} width="17" height="17" />{name}</button>)}
      </div>
    </div>
    {overview && <DayOverview places={scope.places}/>}
    {!mapView && <>
    <details className="map-preferences" open={review !== '' || undefined}>
      <summary><Icon name="pin" width="18" />地图设置与核对状态<Icon name="chevron" width="17" /></summary>
    <div className="categories" role="group" aria-label="核对状态">
      <button aria-pressed={!review} onClick={() => setFilter('review', '')}>全部状态</button>
      <button aria-pressed={review === 'pending'} onClick={() => setFilter('review', 'pending')}>待核对 {scope.places.length - confirmed}</button>
      <button aria-pressed={review === 'verified'} onClick={() => setFilter('review', 'verified')}>已核对 {confirmed}</button>
    </div>
    {(renamed > 0 || catalog.missingLocationOverrides.length > 0) && <p className="source-note" role="status">
      需要重新核对的位置：改名 {renamed} 处，已移除 {catalog.missingLocationOverrides.length} 处。
    </p>}
    {online && <>
      <label className="pending-map-switch">
        <input type="checkbox" role="switch" checked={showPending} onChange={(event) => {
          setSelection([])
          onShowPending(event.target.checked)
        }} />
        显示待核对地点
      </label>
      {showPending && <div className="pending-map-legend">
        <span><b className="legend-verified" aria-hidden="true"></b> 已核对</span>
        <span><b className="legend-candidate" aria-hidden="true"></b> 候选位置</span>
        <span><b className="legend-area" aria-hidden="true"></b> 片区参考</span>
        <span><b className="legend-city" aria-hidden="true"></b> 待定位目录</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">片区参考点 © OpenStreetMap</a>
      </div>}
    </>}
    <Link className="button secondary" to="/import">更新攻略</Link>
    </details>
    </>}
    {mapView && <>
      <div className="map-with-selection">
      <TravelMap points={pins} scopeKey={scopeKey} overview={!query && !category && !review && !scope.title} onSelect={selectPins} position={position} onLocation={setPosition}
        session={session} wasOpened={wasOpened || catalog.places.length > 0} onOpen={onOpen} />
      {first && <section className="map-selection" aria-label="地图地点卡">
        <div className="page-heading">
          <h2>{selected.length > 1 ? '相邻地点' : first.preview?.kind === 'area' ? `${first.name}片区` : first.name}</h2>
          <button className="round-control" aria-label="收起地点卡" onClick={() => setSelection([])}><Icon name="close" /></button>
        </div>
        {first.preview && <p className="source-note">{first.preview.kind === 'city'
          ? '点地点名查看照片和攻略。'
          : first.preview.kind === 'area' ? '片区参考点，列表内地点的具体位置待核对。' : '候选位置，核对后可导航。'}</p>}
        <ul className="place-list">{selected.flatMap((point) => (point.preview?.placeIds ?? [point.id]).map((id) => {
          const place = catalog.placeById.get(id)
          return place && <li key={JSON.stringify([id, point.branchLabel])}>
            <ArticleLink background={location} to={placePath(id, point.branchLabel)}
              title={point.branchLabel ? point.name : place.name}
              subtitle={[categoryLabel[place.category], point.preview ? '待核对' : '', point.preview?.address ?? point.address ?? place.address, position && !point.preview ? '直线距离约 ' + straightDistance(position, point.coord) : '']
                .filter(Boolean).join(' · ')} />
          </li>
        }))}</ul>
      </section>}
      </div>
      {pins.length === 0 && <p className="map-empty">没有匹配的地点，请调整筛选。</p>}
      {review && <button className="button secondary reset-review" onClick={() => setFilter('review', '')}>清除核对筛选 <Icon name="close" /></button>}
    </>}
    {!mapView && places.length > 0 && <section className="article-block place-results">
      <h2>{pins.length ? '地点列表' : '待核对地点'} <small>{places.length}</small></h2>
      <ul className="place-list">{places.map((place, index) => <li key={place.id + ':' + index}>
        <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={day ? (scope.places.findIndex(p => p.id === place.id)+1)+' · '+place.name : place.name}
          subtitle={categoryLabel[place.category] + (place.status === 'pending' ? ' · 位置待核对' :
            ' · ' + place.address + (position ? ' · 直线距离约 ' + straightDistance(position, place.coord) : ''))} />
      </li>)}</ul>
    </section>}
    {!mapView && !places.length && <EmptyState icon="search" title="没有匹配的地点" text="试试其他关键词或分类。" action={null} />}
    {!mapView && <details className="data-details">
      <summary>查看导入记录</summary>
      <LibraryStatusCard library={library} preview />
    </details>}
  </section>
}
