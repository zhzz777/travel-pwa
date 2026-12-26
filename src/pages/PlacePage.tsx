import { Icon } from '../components/Icon'
import { localDay } from '../data/personal'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router-dom'
import { ArticleLink, BackButton } from '../components/CatalogControls'
import { EmptyState } from '../components/EmptyState'
import { PhotoGallery } from '../components/PhotoGallery'
import { LocationReview } from '../components/LocationReview'
import { addPlaceToPlan, categoryLabel, toggleSaved } from '../data/catalog'
import type { Catalog, UserPlaces } from '../data/catalog'
import type { Place } from '../data/schema'
import type { LocationCandidate } from '../data/locationOverrides'
import { branchTitle, verifiedBranches } from '../data/locationOverrides'
import { navigationLinks } from '../map/navigation'

function ActionPanel({ place, user }: { place: Place; user?: UserPlaces }) {
  const [planning, setPlanning] = useState(false)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [showAddress, setShowAddress] = useState(false)
  const saved = user?.saved.some((entry) => entry.placeId === place.id) ?? false
  const [today] = useState(localDay)

  async function save() {
    setWorking(true)
    setError('')
    try {
      await toggleSaved(place.id)
      setMessage(saved ? '已取消收藏。' : '已收藏。')
    } catch {
      setError('收藏未能保存，请重试。')
    } finally { setWorking(false) }
  }

  async function addToPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const date = new FormData(event.currentTarget).get('date')
    if (typeof date !== 'string' || !date) return
    setWorking(true)
    setError('')
    try {
      const added = await addPlaceToPlan(place.id, date)
      setMessage(added ? '已加入 ' + date + ' 的行程。' : '当天的行程已有这个地点。')
      setPlanning(false)
    } catch {
      setError('行程未能保存，请重试。')
    } finally { setWorking(false) }
  }

  const navigation = navigationLinks(place)
  async function copyAddress() {
    if (place.status !== 'verified') return
    setError('')
    setMessage('')
    setShowAddress(false)
    try {
      await navigator.clipboard.writeText(place.address)
      setMessage('已复制地址。')
    } catch {
      // 剪贴板未授权时保留可选择的地址，不丢失后续操作入口。
      setShowAddress(true)
      setMessage('可以在下方手动复制地址。')
    }
  }

  return <section className="article-block" aria-label="地点操作">
    <div className="action-row">
      <button className="button secondary" aria-pressed={saved} disabled={!user || working}
        onClick={save}><Icon name="heart" width="18" fill={saved ? "currentColor" : "none"} />{saved ? '已收藏' : '收藏'}</button>
      <button className="button secondary" aria-expanded={planning} disabled={working}
        onClick={() => setPlanning(!planning)}><Icon name="calendar" width="18" />加入行程</button>
      {navigation ? <>
        <a className="button primary" href={navigation.app} target="_blank" rel="noopener noreferrer"><Icon name="compass" width="18" />打开高德导航</a>
        <a className="button secondary" href={navigation.web} target="_blank" rel="noopener noreferrer">网页路线</a>
        <button type="button" className="button secondary" onClick={copyAddress}>复制地址</button>
      </>
        : <button className="button secondary" disabled aria-describedby="navigation-note">导航</button>}
    </div>
    {showAddress && place.status === 'verified' && <input className="copy-address" aria-label="地点地址" readOnly value={place.address} onFocus={(event) => event.currentTarget.select()} />}
    {!navigation && <p id="navigation-note" className="source-note">地点核对后可使用导航。</p>}
    {planning && <form className="plan-date action-row" onSubmit={addToPlan}>
      <label>行程日期 <input type="date" name="date" required defaultValue={today} /></label>
      <button className="button primary" type="submit" disabled={working}>保存行程</button>
    </form>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}

export function PlacePage({ sheet, catalog, user, previews, onPreview }: {
  sheet?: boolean; catalog: Catalog; user?: UserPlaces; previews: ReadonlyMap<string, LocationCandidate>; onPreview: (place: Place, candidate: LocationCandidate) => void
}) {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const place = id ? catalog.placeById.get(id) : undefined
  if (!place) return <section><BackButton to="/map" />
    <EmptyState icon="pin" title="找不到这个地点" text="攻略包可能已更新，请返回地点列表。" action={null} />
  </section>
  const override = catalog.overrideById.get(place.id)
  const branches = verifiedBranches(place, override)
  const branch = branches.find(({ label }) => label === params.get('branch')) ?? branches[0]
  const displayedPlace = branch && place.status === 'verified' ? {
    ...place, name: branchTitle(place.name, branch.label), address: branch.address, coord: branch.coord,
  } : place
  const guides = place.guideIds.flatMap((guideId) => {
    const guide = catalog.guideById.get(guideId)
    return guide ? [guide] : []
  })
  // 地点没有单独的配图时，先展示已关联攻略的本地照片，并注明来源。
  const option = catalog.trip?.places.find(item => item.id === place.id)
  const photoIds = option ? option.photos : place.photoIds.length ? place.photoIds : [...new Set(guides.flatMap((guide) => guide.photoIds))]
  return <section className="article-page place-detail">
    {!sheet && <BackButton to="/map" />}
    <h1>{displayedPlace.name}</h1>
    <p className="place-meta"><span data-category={place.category}><Icon name={place.category} width="16" height="16" />{categoryLabel[place.category]}</span> {displayedPlace.status === 'pending' ? (previews.get(place.id)?.address ?? displayedPlace.mapHint?.address ?? '位置待核对') : displayedPlace.address}</p>
    {branches.length > 1 && <div className="categories" role="group" aria-label="选择分店">
      {branches.map(({ label }) => <button key={label} type="button" aria-pressed={label === branch?.label}
        onClick={() => setParams({ branch: label }, { replace: true, state })}>{label}</button>)}
    </div>}
    {place.status === 'pending' && place.address && !previews.has(place.id) && <p className="place-meta">地址线索：{place.address}</p>}
    {catalog.ownPhotos.has(place.id) && <PhotoGallery batchId="personal" key={catalog.ownPhotos.get(place.id)?.join()} photoIds={catalog.ownPhotos.get(place.id)!} />}
    {option?.context && <p className="source-note">照片参考 · {option.context}</p>}
    {!option && !place.photoIds.length && photoIds.length > 0 && <p className="source-note">以下照片来自相关攻略。</p>}
    <PhotoGallery key={catalog.batchId + place.id} batchId={catalog.batchId} photoIds={photoIds} />
    {guides.length > 0 && <section className="article-block place-guide-links"><h2>相关攻略</h2>
      <ul className="place-list">{guides.map((guide) =>
        <li key={guide.id}><ArticleLink to={'/guide/' + encodeURIComponent(guide.id)} title={guide.title} /></li>,
      )}</ul>
    </section>}
    {branch && (photoIds.length > 0 || guides.length > 0) &&
      <p className="source-note">照片和攻略来自品牌原笔记，所记门店可能与当前分店不同。</p>}
    {place.summary && <section className="article-block"><h2>建议</h2>
      <p>{place.summary}</p>
      <p className="source-note">以上为原笔记或同组攻略中的记录，消费和营业情况以实际为准。</p>
    </section>}
    <ActionPanel key={JSON.stringify([place.id, branch?.label])} place={displayedPlace} user={user} />
    <details className="data-details"><summary>管理地点位置</summary>
      <LocationReview key={place.id + place.name} place={place} override={override} onPreview={onPreview} />
    </details>
  </section>
}
