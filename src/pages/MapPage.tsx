import { Link } from 'react-router-dom'
import { CoastIllustration } from '../components/CoastIllustration'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { demoCategories, demoPlaces } from '../data/demo'

import type { MapState } from '../map/viewState'

const minZoom = 1
const maxZoom = 1.4
const zoomStep = 0.2

export function MapPage({ demo, state, update }: {
  demo: boolean; state: MapState; update: (patch: Partial<MapState>) => void
}) {
  const places = demo ? demoPlaces.filter((place) =>
    (state.category === '全部' || place.category === state.category) &&
    place.name.includes(state.query.trim()),
  ) : []
  const selected = places.find((place) => place.id === state.selectedId) ?? places[0]

  return <section className="map-page">
    <div className="page-heading">
      <h1>地点地图</h1>
      <button className="button secondary compact" onClick={() => update({ view: state.view === 'map' ? 'list' : 'map' })}>
        <Icon name={state.view === 'map' ? 'list' : 'map'} width="18" height="18" />
        {state.view === 'map' ? '列表' : '地图'}
      </button>
    </div>
    <label className="search">
      <Icon name="search" width="19" height="19" />
      <input type="search" value={state.query} placeholder="搜索地点" aria-label="搜索地点"
        onChange={(event) => update({ query: event.target.value })} />
    </label>
    <div className="categories" role="group" aria-label="地点分类">
      {demoCategories.map((category) => <button key={category} aria-pressed={state.category === category}
        onClick={() => update({ category })}>{category}</button>)}
    </div>
    {!demo ? <EmptyState icon="map" title="还没有地点" text="导入攻略后，可以按类别寻找地点。" /> :
      state.view === 'list' ? (
        places.length ? <ul className="place-list">
          {places.map((place) => <li key={place.id}>
            <Link className="entry" to={'/place/' + place.id + '?demo=1'} state={{ fromPage: true }}>
              <span className="tile-icon"><Icon name="pin" /></span>
              <span><strong>{place.name}</strong><small>{place.category}</small></span>
              <Icon name="arrow" width="18" height="18" />
            </Link>
          </li>)}
        </ul> : <EmptyState icon="search" title="没有匹配地点" text="试试换个关键词或分类。" action={null} />
      ) : <>
        <div className="map-frame" aria-label="演示地点示意图">
          <div className="map-layer" style={{ transform: 'scale(' + state.zoom + ')' }}>
            <CoastIllustration />
            {places.map((place) => <button type="button" className="map-pin" key={place.id}
              style={{ left: place.x + '%', top: place.y + '%' }} aria-label={place.name}
              aria-pressed={selected?.id === place.id}
              onClick={() => update({ selectedId: place.id, collapsed: false })}>
              <Icon name="pin" width="20" height="20" />
            </button>)}
          </div>
          <div className="map-controls" aria-label="调整视角">
            <button aria-label="放大地图" disabled={state.zoom >= maxZoom}
              onClick={() => update({ zoom: Math.min(maxZoom, state.zoom + zoomStep) })}><Icon name="plus" /></button>
            <button aria-label="缩小地图" disabled={state.zoom <= minZoom}
              onClick={() => update({ zoom: Math.max(minZoom, state.zoom - zoomStep) })}><Icon name="minus" /></button>
          </div>
          <span className="map-caption">示意地图 · 虚构地点</span>
        </div>
        {selected ? <div className="place-sheet">
          <div className="sheet-heading">
            <div><strong>{selected.name}</strong><small>{selected.category}</small></div>
            <button className="icon-button" aria-label={state.collapsed ? '展开地点卡' : '收起地点卡'}
              aria-expanded={!state.collapsed} aria-controls="place-card-content"
              onClick={() => update({ collapsed: !state.collapsed })}>
              <Icon name="chevron" style={{ rotate: state.collapsed ? '180deg' : undefined }} />
            </button>
          </div>
          <div id="place-card-content" hidden={state.collapsed}>
            <p>{selected.text}</p>
            <Link className="button secondary" to={'/place/' + selected.id + '?demo=1'} state={{ fromPage: true }}>查看地点</Link>
          </div>
        </div> : <p className="map-empty" role="status">没有匹配地点，试试换个关键词或分类。</p>}
      </>}
  </section>
}
