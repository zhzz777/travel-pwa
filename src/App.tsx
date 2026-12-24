import { useCloud } from './app/useCloud'
import { PlaceSheet } from './components/PlaceSheet'
import { searchQingdaoPlaces } from './map/poiSearch'
import { useOnline } from './app/network'
import type { MapSession } from './map/placeMap'
import type { CandidatePreviews } from './map/pendingMap'
import type { LocationCandidate } from './data/locationOverrides'
import { liveQuery } from 'dexie'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { HashRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CoastIllustration } from './components/CoastIllustration'
import { EmptyState } from './components/EmptyState'
import { Icon } from './components/Icon'
import { readCatalog, readUserPlaces } from './data/catalog'
import type { Catalog, UserPlaces } from './data/catalog'
import { GuidesPage, GuidePage, ReferencePage, RoutePage } from './pages/GuidesPages'
import { PlacesPage } from './pages/PlacesPage'
import { PlacePage } from './pages/PlacePage'

import { getLibraryStatus } from './data/db'
import type { LibraryStatus } from './data/db'
import type { Place } from './data/schema'
import { importLocalFile } from './data/importClient'
import type { ImportProgress } from './data/importer'
import { demoGuide, demoPlaces } from './data/demo'
import { ImportPage } from './pages/ImportPage'
import { MapPage } from './pages/MapPage'
import { initialMapState } from './map/viewState'

const UserPlacesPage = lazy(() => import('./pages/UserPlacesPage').then(({ UserPlacesPage }) => ({ default: UserPlacesPage })))
const PwaStatus = lazy(() => import('./components/PwaStatus'))
const BackupPage = lazy(() => import('./pages/BackupPage').then(({ BackupPage }) => ({ default: BackupPage })))
const noPreviews: CandidatePreviews = new Map()

const tabs = [
  { to: '/map', label: '地图', icon: 'map' },
  { to: '/guides', label: '攻略', icon: 'book' },
  { to: '/plan', label: '行程', icon: 'calendar' },
  { to: '/saved', label: '收藏', icon: 'heart' },
] as const

function Detail({ kind, demo }: { kind: 'guide' | 'place'; demo: boolean }) {
  const { id } = useParams()
  const { search, state } = useLocation()
  const navigate = useNavigate()
  const fallback = (kind === 'guide' ? '/guides' : '/map') + search
  const item = demo && (kind === 'guide'
    ? (demoGuide.id === id ? demoGuide : undefined)
    : demoPlaces.find((place) => place.id === id))

  return <section>
    <button className="button secondary back" onClick={() => state?.fromPage ? navigate(-1) : navigate(fallback, { replace: true })}>
      <Icon name="back" width="18" height="18" /> 返回
    </button>
    {item ? <article className="detail">
      <div className="detail-art"><CoastIllustration /></div>
      <h1>{item.name}</h1>
      <p>{item.text}</p>
    </article> :
      <EmptyState icon={kind === 'guide' ? 'book' : 'pin'} title={kind === 'guide' ? '找不到这篇攻略' : '找不到这个地点'}
        text="请检查浏览模式或先导入攻略。" />}
  </section>
}

function AppShell() {
  const location = useLocation()
  // 演示只读取内置虚构数据。正式界面和演示视图各自持有状态。
  const demo = new URLSearchParams(location.search).get('demo') === '1'
  const [demoMap, setDemoMap] = useState(initialMapState)
  const [personalMap, setPersonalMap] = useState(initialMapState)
  const setMap = demo ? setDemoMap : setPersonalMap
  const suffix = demo ? '?demo=1' : ''
  const content = useRef<HTMLElement>(null)
  const mapSession = useRef<MapSession>({})
  const [mapOpened, setMapOpened] = useState(false)
  const [showPending, setShowPending] = useState(true)
  const [candidateSession, setCandidateSession] = useState<{ batchId: string; places: CandidatePreviews }>()
  const scrollPositions = useRef(new Map<string, number>())
  const [library, setLibrary] = useState<LibraryStatus>()
  const batchId = library?.active?.batchId
  // 弹窗保留地图实例，返回时无需重新加载瓦片和标记。
  const background = !demo && batchId && location.pathname.startsWith('/place/') &&
    location.state?.background?.pathname === '/map' ? location.state.background : undefined
  const routeKey = background?.key ?? location.key
  const navigate = useNavigate()
  const currentPath = useRef(location.pathname)
  const importing = useRef(false)
  const [storageUnavailable, setStorageUnavailable] = useState(false)
  const [loadedCatalog, setLoadedCatalog] = useState<Catalog>()
  const [catalogError, setCatalogError] = useState<string>()
  const [userPlaces, setUserPlaces] = useState<UserPlaces>()

  const candidatePreviews = candidateSession && candidateSession.batchId === batchId ? candidateSession.places : noPreviews
  // 换包时只显示新批次的目录，避免新旧信息在同个页面混用。
  const catalog = !demo && loadedCatalog?.batchId === batchId ? loadedCatalog : undefined
  const catalogStatus = <p role="status">{batchId && catalogError === batchId
    ? '暂时无法读取攻略目录，请刷新页面重试。' : '正在读取本地攻略…'}</p>

  const online = useOnline()
  const looking = !demo && online && showPending && location.pathname === '/map' && !location.search.includes('view=list')
  const [automatic, setAutomatic] = useState<{ batchId: string; places: CandidatePreviews }>()
  const resolved = useRef<{ batchId: string; places: CandidatePreviews }>(null)
  useEffect(() => {
    if (!catalog || !looking) return
    let cancelled = false
    const results = new Map(resolved.current?.batchId === catalog.batchId ? resolved.current.places : undefined)
    const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
    async function resolve() {
      if (!catalog) return
      // 仅查询私人包明确指定的公开店名，按门牌过滤。候选只在本次会话显示。
      for (const place of catalog.places) {
        if (cancelled) return
        if (place.status !== 'pending' || !place.mapLookup || results.has(place.id)) continue
        const { query, name, address } = place.mapLookup
        try {
          const found = (await searchQingdaoPlaces(query)).filter((item) =>
            !/停业|歇业|关闭|暂停开放/.test(item.poiName) &&
            normalize(item.poiName).includes(normalize(name)) && normalize(item.address).includes(normalize(address)))
          if (cancelled) return
          if (found.length === 1) {
            results.set(place.id, found[0])
            resolved.current = { batchId: catalog.batchId, places: new Map(results) }
            setAutomatic(resolved.current)
          }
        } catch {
          // 网络或 SDK 暂不可用时，保留本地参考点和地点名。
        }
        await new Promise((done) => window.setTimeout(done, 1200))
      }
    }
    void resolve()
    return () => { cancelled = true }
    // 已完成的候选只在重新进入地图时读取，避免每次命中都重启队列。
  }, [catalog, looking])
  const previews = useMemo(() => new Map([...(automatic?.batchId === batchId ? automatic?.places ?? [] : []), ...candidatePreviews]),
    [automatic, batchId, candidatePreviews])

  function showCandidate(place: Place, candidate: LocationCandidate) {
    if (!batchId || place.status !== 'pending') return
    // 地图预览仅保存在本次会话，独立于已核对地点和个人备份。
    setCandidateSession((current) => {
      const places = new Map(current?.batchId === batchId ? current.places : undefined)
      places.set(place.id, candidate)
      return { batchId, places }
    })
    setShowPending(true)
    setMapOpened(true)
    navigate({ pathname: '/map', search: '?' + new URLSearchParams({ q: place.name, review: 'pending' }) })
  }

  useEffect(() => {
    if (!batchId || demo) return
    const subscription = liveQuery(() => readCatalog(batchId)).subscribe({
      next: setLoadedCatalog, error: () => setCatalogError(batchId),
    })
    return () => subscription.unsubscribe()
  }, [batchId, demo])

  useEffect(() => {
    if (demo) return
    const subscription = liveQuery(readUserPlaces).subscribe({
      next: setUserPlaces, error: () => setUserPlaces(undefined),
    })
    return () => subscription.unsubscribe()
  }, [demo])
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  useEffect(() => {
    // 监听已提交的批次，刷新和其他标签页更新都能读取当前版本。
    const subscription = liveQuery(() => getLibraryStatus()).subscribe({
      next: (value) => { setLibrary(value); setStorageUnavailable(false) },
      error: () => setStorageUnavailable(true),
    })
    return () => subscription.unsubscribe()
  }, [])

  useLayoutEffect(() => { currentPath.current = location.pathname }, [location.pathname])

  const startImport = useCallback(async (file: File) => {
    if (importing.current) return
    importing.current = true
    setImportError(null)
    setProgress({ phase: 'reading', done: 0, total: 0 })
    try {
      const result = await importLocalFile(file, setProgress)
      if (currentPath.current === '/import') navigate('/map', { replace: true })
      return result
    } catch (error) {
      setImportError(error instanceof Error ? error.message : '导入失败，请重试。')
    } finally {
      importing.current = false
      setProgress(null)
    }
  }, [navigate])
  const cloud = useCloud(!!library && !demo && online, startImport)

  useLayoutEffect(() => {
    // 按历史项复原滚动。详情返回与直接进入页面有各自的位置。
    const element = content.current
    if (element) element.scrollTop = scrollPositions.current.get(routeKey) ?? 0
  }, [routeKey])

  return <div className="app-shell">
    <header className="app-header">
      <Link className="brand" to={demo ? '/map?demo=1' : '/import'}>
        <img className="brand-icon" src={import.meta.env.BASE_URL + 'qingdao-sail.svg'} width="31" height="31" alt="" />
        青岛旅行
      </Link>
      {demo && <Link className="exit-demo" to="/import">退出演示</Link>}
    </header>
    <main ref={content} className="app-content"
      onScroll={(event) => scrollPositions.current.set(routeKey, event.currentTarget.scrollTop)}>
      <Suspense fallback={null}><PwaStatus /></Suspense>
      <Suspense fallback={<p role="status">正在打开页面…</p>}>
      <Routes location={background ?? location}>
        <Route path="/" element={library || storageUnavailable
          ? <Navigate to={library?.active ? '/map' : '/import'} replace />
          : <p role="status">正在读取本地攻略…</p>} />
        <Route path="/import" element={<ImportPage library={library} progress={progress} cloud={cloud} onImport={async file => { if (await startImport(file)) cloud.pause() }}
          error={importError ?? (storageUnavailable ? '无法读取本地存储。请检查浏览器设置。' : null)} />} />
        <Route path="/map" element={!demo && library?.active
          ? (catalog ? <PlacesPage library={library} catalog={catalog} user={userPlaces} session={mapSession} wasOpened={mapOpened} onOpen={() => setMapOpened(true)}
            showPending={showPending} onShowPending={setShowPending} candidatePreviews={previews} /> : catalogStatus)
          : <MapPage demo={demo} state={demo ? demoMap : personalMap}
            update={(patch) => setMap((current) => ({ ...current, ...patch }))} />} />
        <Route path="/guides" element={demo ? <section>
          <h1>旅行攻略</h1>
          <Link className="guide-card" to={'/guide/' + demoGuide.id + suffix} state={{ fromPage: true }}>
            <div className="guide-art"><CoastIllustration /></div>
            <div className="guide-title"><strong>{demoGuide.name}</strong><Icon name="arrow" width="18" height="18" /></div>
          </Link>
        </section> : catalog ? <GuidesPage catalog={catalog} /> : batchId || (!library && !storageUnavailable)
          ? catalogStatus : <section><h1>旅行攻略</h1>
            <EmptyState icon="book" title="还没有攻略" text="导入后，可以在这里浏览图文和路线。" />
          </section>} />
        <Route path="/guides/section/:id" element={demo ? <Detail demo={false} kind="guide" /> : catalog ? <ReferencePage catalog={catalog} />
          : batchId || (!library && !storageUnavailable) ? catalogStatus : <Detail demo={false} kind="guide" />} />
        <Route path="/guides/route/:id" element={demo ? <Detail demo={false} kind="guide" /> : catalog ? <RoutePage catalog={catalog} />
          : batchId || (!library && !storageUnavailable) ? catalogStatus : <Detail demo={false} kind="guide" />} />
        <Route path="/plan" element={!demo ? <UserPlacesPage catalog={catalog} user={userPlaces} mode="plan" />
          : <section><h1>我的行程</h1>
            <EmptyState icon="calendar" title="还没有行程" text="你添加的每日行程会显示在这里。" action={null} />
          </section>} />
        <Route path="/saved" element={!demo ? <UserPlacesPage catalog={catalog} user={userPlaces} mode="saved" />
          : <section><h1>我的收藏</h1>
            <EmptyState icon="heart" title="还没有收藏" text="收藏的地点会显示在这里。" action={null} />
          </section>} />
        <Route path="/backup" element={demo ? <Navigate to="/saved?demo=1" replace /> : <BackupPage catalog={catalog} />} />
        <Route path="/guide/:id" element={demo ? <Detail demo kind="guide" /> : catalog ? <GuidePage catalog={catalog} />
          : batchId || (!library && !storageUnavailable) ? catalogStatus : <Detail demo={false} kind="guide" />} />
        <Route path="/place/:id" element={demo ? <Detail demo kind="place" /> : catalog ? <PlacePage catalog={catalog} user={userPlaces} previews={previews} onPreview={showCandidate} />
          : batchId || (!library && !storageUnavailable) ? catalogStatus : <Detail demo={false} kind="place" />} />
        <Route path="*" element={<Navigate to={'/map' + suffix} replace />} />
      </Routes>
      {background && catalog && <Routes>
        <Route path="/place/:id" element={<PlaceSheet>
          <PlacePage sheet catalog={catalog} user={userPlaces} previews={previews} onPreview={showCandidate} />
        </PlaceSheet>} />
      </Routes>}
      </Suspense>
    </main>
    <nav className="tab-bar" aria-label="主导航">
      {tabs.map(({ to, label, icon }) => <NavLink key={to} to={to + suffix}
        className={(to === '/guides' && location.pathname.startsWith('/guide/')) || (to === '/map' && location.pathname.startsWith('/place/'))
          ? 'detail-active' : undefined}>
        <Icon name={icon} /><span>{label}</span>
      </NavLink>)}
    </nav>
  </div>
}

export default function App() {
  return <HashRouter><AppShell /></HashRouter>
}
