import { useOnline } from '../app/network'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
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

export function PlacesPage({ library, catalog, user, session, wasOpened, onOpen }: {
  library: LibraryStatus; catalog: Catalog; user?: UserPlaces; session: RefObject<MapSession>; wasOpened: boolean; onOpen: () => void
}) {
  const [params, setParams] = useSearchParams()
  const [selection, setSelection] = useState<string[]>([])
  const selectionCard = useRef<HTMLElement>(null)
  useEffect(() => {
    if (selection.length) selectionCard.current?.scrollIntoView({ block: 'nearest' })
  }, [selection])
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
    const places = selectPlaces(scope.places, { query, category, review })
    return { scope, places, points: getMapPoints(places), confirmed: getMapPoints(scope.places).length }
  }, [catalog, guideId, routeId, day, planned, query, category, review])
  const renamed = catalog.places.filter((place) => {
    const override = catalog.overrideById.get(place.id)
    return override && override.originalName !== place.name
  }).length
  const selected = points.filter((point) => selection.includes(point.id))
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
      <TravelMap points={points} onSelect={setSelection} position={position} onLocation={setPosition}
        session={session} wasOpened={wasOpened} onOpen={onOpen} />
      {selected.length > 0 && <section ref={selectionCard} className="article-block map-selection" aria-label="地图地点卡">
        <div className="page-heading">
          <h2>{selected.length > 1 ? '相邻地点' : selected[0].name}</h2>
          <button className="button secondary" onClick={() => setSelection([])}>收起地点卡</button>
        </div>
        <ul className="place-list">{selected.map((point) => {
          const place = catalog.placeById.get(point.id)
          return <li key={point.id}>
            <ArticleLink to={'/place/' + encodeURIComponent(point.id)}
              title={selected.length > 1 ? point.name : '查看地点详情'}
              subtitle={[place?.address, position ? '直线距离约 ' + straightDistance(position, point.coord) : '']
                .filter(Boolean).join(' · ')} />
          </li>
        })}</ul>
      </section>}
      {points.length === 0 && <p className="source-note">
        当前筛选下没有已核对的地图标记，可以先从下面的列表查看详情。
      </p>}
    </>}
    {places.length ? <section className="article-block place-results">
      <h2>{points.length ? '地点列表' : '待核对地点'}</h2>
      <ul className="place-list">{places.map((place, index) => <li key={place.id + ':' + index}>
        <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={place.name}
          subtitle={categoryLabel[place.category] + (place.status === 'pending' ? ' · 位置待核对' :
            ' · ' + place.address + (position ? ' · 直线距离约 ' + straightDistance(position, place.coord) : ''))} />
      </li>)}</ul>
    </section> : <EmptyState icon="search" title="没有匹配的地点" text="试试其他关键词或分类。" action={null} />}
    <details className="data-details">
      <summary>查看导入记录</summary>
      <LibraryStatusCard library={library} preview />
    </details>
    <Link to="/import" className="button secondary">更新攻略</Link>
  </section>
}
