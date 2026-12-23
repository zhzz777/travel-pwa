import { lazy, Suspense } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArticleLink, BackButton, CatalogSearch } from '../components/CatalogControls'
import { EmptyState } from '../components/EmptyState'
import { PhotoGallery } from '../components/PhotoGallery'
import { categoryLabel, getRoutePlaces, matchesSearch } from '../data/catalog'
import type { Catalog } from '../data/catalog'

const GuideText = lazy(() => import('../components/GuideText').then(({ GuideText }) => ({ default: GuideText })))

function ArticleText({ body }: { body: string }) {
  // Markdown 渲染按需加载，让导入和地图列表入口保持轻量。
  return <Suspense fallback={<p role="status">正在打开正文…</p>}><GuideText body={body} /></Suspense>
}

const shelves = [
  { id: 'notes', label: '精选笔记' },
  { id: 'reference', label: '速查与评论' },
  { id: 'routes', label: '路线' },
] as const

export function GuidesPage({ catalog }: { catalog: Catalog }) {
  const [params, setParams] = useSearchParams()
  const shelf = shelves.find(({ id }) => id === params.get('shelf'))?.id ?? 'notes'
  const query = params.get('q') ?? ''
  const filter = (name: string, value: string, replace = false) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace })
  }

  const guides = catalog.guides.filter((guide) =>
    matchesSearch(query, guide.title, guide.body, ...(catalog.related.get(guide.id) ?? []).map((place) => place.name)),
  ).sort((a, b) => Number(matchesSearch(query, b.title)) - Number(matchesSearch(query, a.title)))
  const sections = catalog.sections.filter((section) => matchesSearch(query, section.title, section.body))
  const routes = catalog.routes.filter((route) => matchesSearch(query, route.title,
    ...getRoutePlaces(catalog, route.placeIds).map((place) => place.name),
    ...route.guideIds.flatMap((id) => catalog.guideById.get(id)?.body ?? [])))
  const hasResults = shelf === 'notes' ? guides.length : shelf === 'reference' ? sections.length : routes.length

  return <section className="catalog-page">
    <h1>旅行攻略</h1>
    <CatalogSearch label="搜索攻略或地点" value={query} change={(value) => filter('q', value, true)} />
    <div className="categories" role="group" aria-label="攻略分类">
      {shelves.map(({ id, label }) => <button key={id} aria-pressed={shelf === id}
        onClick={() => filter('shelf', id)}>{label}</button>)}
    </div>
    {hasResults ? <ul className="place-list">
      {shelf === 'notes' && guides.map((guide) => <li key={guide.id}>
        <ArticleLink to={'/guide/' + encodeURIComponent(guide.id)} title={guide.title}
          subtitle={guide.photoIds.length ? guide.photoIds.length + ' 张照片' : undefined} />
      </li>)}
      {shelf === 'reference' && sections.map((section) => <li key={section.order}>
        <ArticleLink to={'/guides/section/' + section.order} title={section.title} />
      </li>)}
      {shelf === 'routes' && routes.map((route) => <li key={route.id}>
        <ArticleLink to={'/guides/route/' + encodeURIComponent(route.id)} title={route.title}
          subtitle={route.placeIds.length + ' 处地点'} />
      </li>)}
    </ul> : <EmptyState icon="search" title="没有匹配的内容" text="试试其他关键词或分类。" action={null} />}
  </section>
}

const sourceNote = '价格、营业和交通信息来自原笔记，出发前请核对。'

function MissingGuide({ back }: { back: string }) {
  return <section><BackButton to={back} /><EmptyState icon="book" title="找不到这项攻略"
    text="攻略包可能已更新，请返回目录查看。" action={null} /></section>
}

export function GuidePage({ catalog }: { catalog: Catalog }) {
  const { id } = useParams()
  const guide = id ? catalog.guideById.get(id) : undefined
  if (!guide) return <MissingGuide back="/guides" />
  const related = catalog.related.get(guide.id) ?? []
  const routes = catalog.routes.filter((route) => route.guideIds.includes(guide.id))
  return <section className="article-page">
    <BackButton to="/guides" />
    <h1>{guide.title}</h1>
    <PhotoGallery key={catalog.batchId + guide.id} batchId={catalog.batchId} photoIds={guide.photoIds} />
    <p className="source-note">{sourceNote}</p>
    <ArticleText body={guide.body} />
    {related.length > 0 && <section className="article-block">
      <h2>相关地点</h2>
      <Link to={'/map?' + new URLSearchParams({ guide: guide.id })} className="button secondary"
        state={{ fromPage: true }}>查看整篇地点</Link>
      <ul className="place-list">{related.map((place) => <li key={place.id}>
        <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={place.name} subtitle={categoryLabel[place.category]} />
      </li>)}</ul>
    </section>}
    {routes.length > 0 && <section className="article-block"><h2>相关路线</h2>
      <ul className="place-list">{routes.map((route) => <li key={route.id}>
        <ArticleLink to={'/guides/route/' + encodeURIComponent(route.id)} title={route.title} />
      </li>)}</ul>
    </section>}
  </section>
}

export function ReferencePage({ catalog }: { catalog: Catalog }) {
  const { id } = useParams()
  const section = catalog.sections.find((section) => String(section.order) === id)
  const back = '/guides?shelf=reference'
  if (!section) return <MissingGuide back={back} />
  // 源文档拆成章节后，Markdown 的引用定义可能仍在其他章节。
  const definitions = catalog.sections.flatMap(({ body }) =>
    body.match(/^\[[^\]\r\n]+\]:\s*https:\/\/\S+[^\r\n]*$/gm) ?? [],
  )
  return <section className="article-page">
    <BackButton to={back} />
    <h1>{section.title}</h1>
    <p className="source-note">{sourceNote}</p>
    {section.body.trim() ? <ArticleText body={[section.body, ...definitions].join('\n\n')} /> :
      <p>这项内容的细分条目可在「速查与评论」目录中查看。</p>}
  </section>
}

export function RoutePage({ catalog }: { catalog: Catalog }) {
  const { id } = useParams()
  const route = catalog.routes.find((route) => route.id === id)
  const back = '/guides?shelf=routes'
  if (!route) return <MissingGuide back={back} />
  return <section className="article-page">
    <BackButton to={back} />
    <h1>{route.title}</h1>
    <p className="source-note">以下为原笔记列出的选站顺序。公交班次及站点以当地实时信息为准。</p>
    <Link className="button secondary" to={'/map?' + new URLSearchParams({ route: route.id })}
      state={{ fromPage: true }}>在地图查看选站</Link>
    <ol className="route-stops">{getRoutePlaces(catalog, route.placeIds).map((place, index) =>
      <li key={place.id + ':' + index}>
        <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={place.name}
          subtitle={place.status === 'pending' ? '位置待核对' : place.address} />
      </li>)}</ol>
    <section className="article-block"><h2>路线出处</h2>
      <ul className="place-list">{route.guideIds.map((id) => {
        const guide = catalog.guideById.get(id)
        return guide && <li key={id}><ArticleLink to={'/guide/' + encodeURIComponent(id)} title={guide.title} /></li>
      })}</ul>
    </section>
  </section>
}
