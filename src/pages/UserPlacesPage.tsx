import { TripImport, TripPlanner } from '../components/TripPlanner'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArticleLink } from '../components/CatalogControls'
import { EmptyState } from '../components/EmptyState'
import type { Catalog, UserPlaces } from '../data/catalog'
import type { PlanEntry, SavedPlace } from '../data/db'
import { byPlanOrder, localDay, movePlanEntry, NOTE_LIMIT, removePlanEntry, removeSaved, savePlaceNote, setSavedStatus } from '../data/personal'
import { navigationLinks } from '../map/navigation'

function SavedItem({ entry, catalog, note }: { entry: SavedPlace; catalog?: Catalog; note: string }) {
  const place = catalog?.placeById.get(entry.placeId)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function update(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try { await action() }
    catch { setError('保存失败，请重试。') }
    finally { setBusy(false) }
  }

  return <li className="personal-item">
    {place ? <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={place.name} />
      : <p className="missing-reference">原地点尚未匹配，保留收藏和备注。</p>}
    <div className="action-row" role="group" aria-label={place ? place.name + '收藏状态' : '收藏状态'}>
      <button className="button secondary personal-status" disabled={busy}
        aria-pressed={entry.status === 'saved'} onClick={() => update(() => setSavedStatus(entry.placeId, 'saved'))}>想去</button>
      <button className="button secondary personal-status" disabled={busy}
        aria-pressed={entry.status === 'visited'} onClick={() => update(() => setSavedStatus(entry.placeId, 'visited'))}>已去</button>
      <button className="button secondary" disabled={busy} onClick={() => setEditing(!editing)}>
        {editing ? '收起备注' : '编辑备注'}
      </button>
      <button className="button secondary" disabled={busy} onClick={() => update(() => removeSaved(entry.placeId))}>取消收藏</button>
    </div>
    {editing ? <form className="note-editor" onSubmit={(event) => {
      event.preventDefault()
      const value = new FormData(event.currentTarget).get('note')
      if (typeof value === 'string') void update(async () => {
        await savePlaceNote(entry.placeId, value)
        setEditing(false)
      })
    }}>
      <label>个人备注<textarea name="note" defaultValue={note} maxLength={NOTE_LIMIT} rows={3} disabled={busy} /></label>
      <button className="button primary" type="submit" disabled={busy}>保存备注</button>
    </form> : note && <p className="saved-note">{note}</p>}
    {error && <p role="alert">{error}</p>}
  </li>
}

function PlanItem({ entry, index, total, catalog }: { entry: PlanEntry; index: number; total: number; catalog?: Catalog }) {
  const place = catalog?.placeById.get(entry.placeId)
  const links = place && navigationLinks(place)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function change(action: () => Promise<unknown>) {
    setError('')
    setBusy(true)
    try { await action() }
    catch { setError('无法更新行程，请重试。') }
    finally { setBusy(false) }
  }
  return <li className="personal-item">
    {place ? <ArticleLink to={'/place/' + encodeURIComponent(place.id)} title={place.name} />
      : <p className="missing-reference">原地点尚未匹配</p>}
    <div className="action-row">
      <button type="button" className="button secondary" disabled={busy || index === 0}
        onClick={() => change(() => movePlanEntry(entry.id, -1))}>上移</button>
      <button type="button" className="button secondary" disabled={busy || index === total - 1}
        onClick={() => change(() => movePlanEntry(entry.id, 1))}>下移</button>
      <button type="button" className="button secondary" disabled={busy}
        onClick={() => change(() => removePlanEntry(entry.id))}>移除</button>
      {links ? <a className="button secondary" href={links.app} target="_blank" rel="noopener noreferrer">单站导航</a>
        : <span className="plan-unverified">核对地点后可导航</span>}
    </div>
    {error && <p role="alert">{error}</p>}
  </li>
}

export function UserPlacesPage({ mode, catalog, user }: {
  mode: 'saved' | 'plan'; catalog?: Catalog; user?: UserPlaces
}) {
  const [status, setStatus] = useState<'all' | SavedPlace['status']>('all')
  const [today] = useState(localDay)
  const [allDays,setAllDays] = useState(false)
  const isPlan = mode === 'plan'
  const notes = new Map(user?.notes.map((note) => [note.placeId, note.text]))
  const saved = user?.saved.filter((entry) => status === 'all' || entry.status === status) ?? []
  const days = new Map<string, PlanEntry[]>()
  for (const entry of user?.plans ?? []) {
    if (entry.tentative) continue
    const day = days.get(entry.date) ?? []
    day.push(entry)
    days.set(entry.date, day)
  }

  return <section className="catalog-page">
    <div className="page-heading">
      <h1>{isPlan ? '我的行程' : '我的收藏'}</h1>
      <Link to="/backup" state={{ fromPage: true }} className="button secondary">备份与恢复</Link>
    </div>
    {!catalog && <p className="source-note">导入攻略包后可以匹配个人记录中的地点。 <Link to="/import">前往导入</Link></p>}
    {isPlan && catalog && <>
      {catalog.trip && user && <TripPlanner key={JSON.stringify(catalog.trip.days)} trip={catalog.trip} user={user} catalog={catalog}/>}
      <TripImport loaded={!!catalog.trip}/>
      {catalog.trip && <button className="button secondary" onClick={()=>setAllDays(!allDays)}>{allDays ? "收起全部日期" : "查看全部日期"}</button>}
    </>}
    {isPlan ? (!catalog?.trip || allDays) && <>
      {days.has(today) && catalog && <Link className="button primary"
        to={'/map?' + new URLSearchParams({ day: today })} state={{ fromPage: true }}>今日地图</Link>}
      {days.size ? [...days.keys()].sort().map((date) => {
        const entries = (days.get(date) ?? []).sort(byPlanOrder)
        return <section className="article-block" key={date} aria-label={'行程 ' + date}>
          <div className="page-heading"><h2>{date}{date === today ? ' · 今日' : ''}</h2>
            {catalog && <Link className="button secondary" to={'/map?' + new URLSearchParams({ day: date })}
              state={{ fromPage: true }}>当天地图</Link>}
          </div>
          <ol className="route-stops">
            {entries.map((entry, index) =>
              <PlanItem key={entry.id} entry={entry} index={index} total={entries.length} catalog={catalog} />,
            )}
          </ol>
        </section>
      }) : <EmptyState icon="calendar" title="还没有行程" text="从地点详情选择日期，就可以加入行程。" action={null} />}
    </> : <>
      <div className="categories" role="group" aria-label="收藏筛选">
        <button aria-pressed={status === 'all'} onClick={() => setStatus('all')}>全部</button>
        <button aria-pressed={status === 'saved'} onClick={() => setStatus('saved')}>想去</button>
        <button aria-pressed={status === 'visited'} onClick={() => setStatus('visited')}>已去</button>
      </div>
      {saved.length ? <ul className="place-list user-places">
        {saved.map((entry) => <SavedItem key={entry.placeId} entry={entry} catalog={catalog} note={notes.get(entry.placeId) ?? ''} />)}
      </ul> : <EmptyState icon="heart" title={status === 'all' ? '还没有收藏' : '该分类暂无地点'}
        text="从地点详情收藏你想去的地方。" action={null} />}
    </>}
  </section>
}
