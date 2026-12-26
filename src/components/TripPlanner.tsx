import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { categoryLabel, matchesSearch } from '../data/catalog'
import type { Catalog, UserPlaces } from '../data/catalog'
import { db } from '../data/db'
import type { PlanEntry } from '../data/db'
import { byPlanOrder, localDay, savePlaceNote } from '../data/personal'
import { appendStops, changeDay, importTrip } from '../data/trip'
import type { Option, Trip } from '../data/trip'
import { straightDistance } from '../map/placeMap'
import { navigationLinks } from '../map/navigation'
import { LocalPhoto } from './LocalPhoto'
import { PhotoGallery } from './PhotoGallery'
import { Icon } from './Icon'
import './trip.css'

export function TripImport({ loaded }: { loaded: boolean }) {
  const [message, setMessage] = useState('')
  return (
    <details className="trip-import" open={!loaded}>
      <summary>{loaded ? '更新本机行程模板' : '导入行程模板'}</summary>
      <p>选择私人行程 JSON，导入后在本机按天挑选。更新模板会保留已选行程。</p>
      <input
        type="file"
        aria-label="选择行程模板"
        accept=".json"
        onChange={async (event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          setMessage('正在导入…')
          try {
            await importTrip(file)
            setMessage('已保存到本机')
          } catch (e) {
            setMessage(e instanceof SyntaxError ? '无法解析文件，请选择行程模板 JSON。' : String(e))
          }
        }}
      />
      <p role="status">{message}</p>
    </details>
  )
}

type Props = { catalog: Catalog; user: UserPlaces; trip: Trip }
type View = '挑选地点' | '组合路线' | '时间轴' | '待定'
const views: View[] = ['挑选地点', '组合路线', '时间轴', '待定']

function clockMinutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

export function TripPlanner({ catalog, user, trip }: Props) {
  // 进入地图、完整详情再返回时恢复本次浏览的日期和时段。
  const [resume] = useState(() => {
    try {
      return new URLSearchParams(sessionStorage.getItem('trip-view') ?? '')
    } catch {
      return new URLSearchParams()
    }
  })
  const [date, setDate] = useState(
    () =>
      trip.days.find((day) => day.date === resume.get('date'))?.date ??
      trip.days.find((day) => day.date === localDay())?.date ??
      trip.days[0].date,
  )
  const day = trip.days.find((d) => d.date === date) ?? trip.days[0]
  const [slotIndex, setSlot] = useState(Number(resume.get('slot')) || 0)
  const slot = day.slots[slotIndex] ?? day.slots[0]
  const [view, setView] = useState<View>(
    () =>
      views.find((v) => v === resume.get('view')) ??
      (user.plans.some((row) => row.date === date && !row.tentative) ? '时间轴' : '组合路线'),
  )
  useEffect(() => {
    try {
      sessionStorage.setItem('trip-view', new URLSearchParams({ date, slot: String(slotIndex), view }).toString())
    } catch {
      /* 隐私浏览模式下仅保留页面内状态。 */
    }
  }, [date, slotIndex, view])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Option>()
  const [stopTime, setStopTime] = useState('')
  const [compare, setCompare] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  const [replace, setReplace] = useState<PlanEntry>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<{ before: PlanEntry[]; after: PlanEntry[] }>()
  const modal = useRef<HTMLDialogElement>(null)
  const header = useRef<HTMLDivElement>(null)
  const options = new Map(trip.places.map((p) => [p.id, p]))
  const rows = user.plans.filter((row) => row.date === date).sort(byPlanOrder)
  const itinerary = rows.filter((row) => !row.tentative)
  const active = itinerary.filter((row) => !row.skipped)
  const previous = active.filter((row) => row.time && row.time <= slot.time).at(-1)
  const lookup = (id: string) => catalog.placeById.get(id)
  const name = (id: string) => lookup(id)?.name ?? '地点待匹配'
  const current = (id: string) => rows.find((row) => row.placeId === id)
  const distance = (from: string | undefined, to: string) => {
    const a = from && lookup(from)?.coord
    const b = lookup(to)?.coord
    return a && b && from !== to ? straightDistance(a, b) : ''
  }
  function reset(next: View) {
    setView(next)
    setReplace(undefined)
    setQuery('')
    setComparing(false)
    header.current?.closest('.app-content')?.scrollTo(0, 0)
  }
  async function commit(next: PlanEntry[], text: string, reverting = false) {
    setBusy(true)
    try {
      const after = await changeDay(date, reverting && undo ? undo.after : rows, next)
      setUndo(reverting ? undefined : { before: rows, after })
      setReplace(undefined)
      setMessage(text)
      modal.current?.close()
    } catch (e) {
      setMessage(String(e))
    } finally {
      setBusy(false)
    }
  }
  function patch(entry: PlanEntry, fields: Partial<PlanEntry>) {
    return commit(
      rows.map((row) => (row.id === entry.id ? { ...row, ...fields } : row)),
      '已更新',
    )
  }
  function choose(p: Option, tentative = false) {
    const existing = current(p.id)
    if (replace && !rows.some((row) => row.id === replace.id)) {
      setReplace(undefined)
      setMessage('原站点已更改，请重新选择。')
      return
    }
    if (replace) {
      if (existing && !existing.tentative) return
      const updated = rows
        .filter((r) => r.placeId !== p.id)
        .map((r) =>
          r.id === replace.id
            ? { ...r, id: crypto.randomUUID(), placeId: p.id, minutes: p.minutes, skipped: false, visited: false }
            : r,
        )
      return commit(updated, '已替换为' + p.name)
    }
    if (existing && !!existing.tentative === tentative)
      return commit(
        rows.filter((r) => r.id !== existing.id),
        '已移除' + p.name,
      )
    if (existing) return patch(existing, { tentative, skipped: false, visited: false })
    const time = selected && stopTime ? stopTime : slot.time
    return commit(
      appendStops(date, rows, [{ id: p.id, time, minutes: p.minutes, tentative }]),
      tentative ? '已设待定' : '已加入 ' + time,
    )
  }
  function actions(p: Option) {
    const existing = current(p.id)
    const included = existing && !existing.tentative
    return (
      <div className="trip-actions">
        <button disabled={busy || (!!replace && included)} aria-pressed={!!included} onClick={() => choose(p)}>
          {included ? '✓ 已加入' : replace ? '替换为此处' : '＋ 加入'}
        </button>
        {!replace && (
          <button disabled={busy} aria-pressed={!!existing?.tentative} onClick={() => choose(p, true)}>
            待定
          </button>
        )}
      </div>
    )
  }
  function open(p: Option, time = '') {
    setStopTime(time)
    setMessage('')
    setUndo(undefined)
    setSelected(p)
    modal.current?.showModal()
  }
  async function addPhoto(file: File, place: Option) {
    setBusy(true)
    try {
      if (!/^image\/(jpeg|webp|png)$/.test(file.type) || file.size > 12 * 1024 * 1024)
        throw Error('请选择 12 MB 以内的 JPG、PNG 或 WebP 照片。')
      const url = URL.createObjectURL(file)
      try {
        const img = new Image()
        img.src = url
        await img.decode()
      } finally {
        URL.revokeObjectURL(url)
      }
      const id = crypto.randomUUID()
      await db.personalPhotos.add({ id, placeId: place.id, blob: file, caption: place.name })
      setMessage('照片已存到本机')
    } catch (e) {
      setMessage(String(e))
    } finally {
      setBusy(false)
    }
  }
  function cover(p: Option) {
    const own = catalog.ownPhotos.get(p.id)?.[0]
    if (own) return <LocalPhoto key={own} batchId="personal" photoId={own} />
    if (p.photos.length)
      return <LocalPhoto key={catalog.batchId + p.photos[0]} batchId={catalog.batchId} photoId={p.photos[0]} />
    if (p.merchant !== undefined && trip.merchants) {
      // 原始收藏截图六行的缩略图位置，详情里可以查看整张原图。
      return (
        <span
          className="merchant-thumb"
          style={{
            backgroundImage: 'url(' + trip.merchants + ')',
            backgroundPosition: 'left 5% top ' + [25.9, 40.45, 54.95, 69.45, 83.95, 98.45][p.merchant] + '%',
          }}
        />
      )
    }
    return <Icon name={p.category} width="38" height="38" />
  }
  function card(p: Option) {
    const gap = distance(previous?.placeId, p.id)
    return (
      <article className="trip-card" key={p.id}>
        <button className="trip-info" onClick={() => open(p)}>
          <div className="trip-cover" data-category={p.category}>
            {cover(p)}
            {!catalog.ownPhotos.has(p.id) && !p.photos.length && p.image && p.merchant === undefined && (
              <img
                className="trip-online"
                loading="lazy"
                src={p.image}
                alt={p.name}
                referrerPolicy="no-referrer"
                onError={(e) => e.currentTarget.removeAttribute('src')}
              />
            )}
            <small>{p.context ? '周边参考' : categoryLabel[p.category]}</small>
          </div>
          <strong>{p.name}</strong>
          <small>
            {p.area} · {p.minutes} 分钟
          </small>
          {gap && <small>距上站直线 {gap}</small>}
          <p>{p.summary}</p>
        </button>
        <button
          className="trip-compare"
          aria-pressed={compare.includes(p.id)}
          disabled={compare.length >= 3 && !compare.includes(p.id)}
          onClick={() =>
            setCompare(compare.includes(p.id) ? compare.filter((id) => id !== p.id) : [...compare, p.id])
          }
        >
          对比
        </button>
        {actions(p)}
      </article>
    )
  }
  function reorder(from: number, to: number) {
    if (busy || from === to || from < 0 || to < 0 || to >= itinerary.length) return
    const sorted = [...itinerary]
    sorted.splice(to, 0, ...sorted.splice(from, 1))
    let index = 0
    // 调序时保留时间段，地点和个人备注一起移动。
    const next = rows.map((row) => (row.tentative ? row : { ...sorted[index++], time: row.time }))
    return commit(next, '顺序已调整')
  }
  function move(entry: PlanEntry, step: number) {
    const from = itinerary.indexOf(entry)
    return reorder(from, from + step)
  }
  const listed = comparing
    ? compare
    : view === '待定'
      ? rows.filter((r) => r.tentative).map((r) => r.placeId)
      : slot.ids
  const candidates =
    query.trim() && !comparing && view === '挑选地点'
      ? trip.places.filter((p) => matchesSearch(query, p.name, p.area, p.summary, categoryLabel[p.category]))
      : listed.flatMap((id) => options.get(id) ?? [])
  const chosen = selected && lookup(selected.id)
  const navigation = chosen && navigationLinks(chosen)
  return (
    <div className="trip" ref={header}>
      <div className="trip-title">
        <h2>{trip.title}</h2>
        <span>日落 {day.sunset}</span>
      </div>
      <div className="trip-sticky">
        <div className="trip-days">
          {trip.days.map((d) => (
            <button
              disabled={busy}
              key={d.date}
              aria-pressed={d.date === date}
              onClick={() => {
                setDate(d.date)
                setSlot(0)
                setCompare([])
                setUndo(undefined)
                setMessage('')
                reset(view)
              }}
            >
              {+d.date.slice(5, 7)}月{+d.date.slice(8)}日
              <small>{new Date(d.date + 'T12:00:00').toLocaleDateString('zh-CN', { weekday: 'short' })}</small>
            </button>
          ))}
        </div>
        <div className="trip-tabs">
          {views.map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => reset(v)}>
              {v}
            </button>
          ))}
        </div>
        {view === '挑选地点' && (
          <div className="categories">
            {day.slots.map((s, i) => (
              <button
                key={s.label}
                aria-pressed={slot === s}
                onClick={() => {
                  setSlot(i)
                  setQuery('')
                  setComparing(false)
                  header.current?.closest('.app-content')?.scrollTo(0, 0)
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {view === '挑选地点' && (
        <>
          <div className="trip-meta">
            {replace ? '替换 ' + name(replace.placeId) : slot.time + ' · ' + slot.label}
            {replace && <button onClick={() => reset('时间轴')}>取消替换</button>}
            {compare.length > 0 && (
              <button onClick={() => setComparing(!comparing)}>
                {comparing ? '返回备选' : '对比 ' + compare.length + ' 处'}
              </button>
            )}
          </div>
          {!comparing && (
            <input
              type="search"
              placeholder="搜索全程地点、片区或特色"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </>
      )}
      {(view === '挑选地点' || view === '待定') &&
        (candidates.length ? (
          <div className={'trip-grid' + (comparing && candidates.length > 2 ? ' comparing' : '')}>
            {candidates.map(card)}
          </div>
        ) : (
          <p>{view === '待定' ? '在备选卡片点「待定」，临时换店时来这里找。' : '没有匹配的地点'}</p>
        ))}
      {view === '组合路线' &&
        day.routes.map((route) => {
          const stops = route.stops.map((s) => ({ ...s, minutes: options.get(s.id)!.minutes }))
          const pictures = stops
            .map((stop) => options.get(stop.id)!)
            .filter((p) => p.photos.length || p.image || p.merchant !== undefined || catalog.ownPhotos.has(p.id))
            .slice(0, 3)
          const fresh = stops.filter((s) => !current(s.id) || current(s.id)?.tentative)
          return (
            <article className="trip-route" key={route.title}>
              {pictures.length > 0 && (
                <div className="trip-strip">
                  {pictures.map((p) => (
                    <button
                      key={p.id}
                      aria-label={p.name}
                      onClick={() => open(p, stops.find((s) => s.id === p.id)?.time)}
                    >
                      {cover(p)}
                      {p.image && !catalog.ownPhotos.has(p.id) && (
                        <img
                          className="trip-online"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          src={p.image}
                          alt={p.name}
                          onError={(e) => e.currentTarget.removeAttribute('src')}
                        />
                      )}
                    </button>
                  ))}
                </div>
              )}
              <h2>{route.title}</h2>
              <p>{route.hint}</p>
              {stops.map((stop) => (
                <button className="trip-stop" key={stop.id} onClick={() => open(options.get(stop.id)!, stop.time)}>
                  <time>{stop.time}</time>
                  {name(stop.id)}
                  {current(stop.id) && !current(stop.id)?.tentative ? ' ✓' : ''}
                </button>
              ))}
              <button
                className="button primary"
                disabled={busy || !fresh.length}
                onClick={() => {
                  if (
                    itinerary.length &&
                    !window.confirm(
                      '保留已有站点和时间，补入 ' + fresh.length + ' 处。重叠时间可以在时间轴调整，继续吗？',
                    )
                  )
                    return
                  void commit(appendStops(date, rows, stops), '已加入路线，保留已有站点')
                }}
              >
                {fresh.length ? '加入路线 · ' + fresh.length + ' 处' : '已加入全部地点'}
              </button>
            </article>
          )
        })}
      {view === '时间轴' && !itinerary.length && <p>还没安排这一天，可以先挑选地点或加入一条组合路线。</p>}
      {view === '时间轴' &&
        itinerary.map((row, i) => {
          const p = options.get(row.placeId)
          const prior = itinerary
            .slice(0, i)
            .filter((r) => !r.skipped)
            .at(-1)
          const gap = distance(prior?.placeId, row.placeId)
          const link = lookup(row.placeId)
          const nav = link && navigationLinks(link)
          const conflict =
            !row.skipped &&
            prior?.time &&
            row.time &&
            clockMinutes(prior.time) + (prior.minutes ?? 0) > clockMinutes(row.time)
          return (
            <article className="trip-route" data-order={i} key={row.id}>
              <button
                className="trip-grip"
                aria-label="拖动调整顺序"
                onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.style.transform =
                      'translateY(' +
                      (e.clientY - e.currentTarget.parentElement!.getBoundingClientRect().top - 28) +
                      'px)'
                  }
                }}
                onLostPointerCapture={(e) => {
                  e.currentTarget.style.transform = ''
                }}
                onPointerUp={(e) => {
                  e.currentTarget.style.transform = ''
                  const target = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest<HTMLElement>('[data-order]')
                  if (target) void reorder(i, Number(target.dataset.order))
                }}
              >
                ☰
              </button>
              {gap && <small>距上站直线 {gap}</small>}
              {p && (
                <button className="trip-mini" onClick={() => open(p)} aria-label={p.name}>
                  {cover(p)}
                </button>
              )}
              <h2>
                {row.skipped ? '' : active.indexOf(row) + 1 + '　'}
                {name(row.placeId)}
                {row.skipped ? ' · 已跳过' : row.visited ? ' · 已去' : ''}
              </h2>
              {conflict && <p className="trip-warn">与上一站时间重叠，请调整时间</p>}
              {p?.category === 'sight' && row.time && row.time >= day.sunset && (
                <p className="trip-warn">到达时已过日落</p>
              )}
              <form
                key={[row.time, row.minutes].join()}
                onSubmit={(event) => {
                  event.preventDefault()
                  const data = new FormData(event.currentTarget)
                  void patch(row, { time: String(data.get('time')), minutes: Number(data.get('minutes')) })
                }}
              >
                <input type="time" aria-label="到达时间" name="time" required defaultValue={row.time} />
                <input
                  type="number"
                  aria-label="停留分钟"
                  min="5"
                  max="720"
                  required
                  name="minutes"
                  defaultValue={row.minutes ?? 45}
                />{' '}
                分<button disabled={busy}>保存</button>
              </form>
              <div className="trip-tools">
                {p ? (
                  <button onClick={() => open(p)}>详情</button>
                ) : (
                  <Link to={'/place/' + encodeURIComponent(row.placeId)}>详情</Link>
                )}
                <button disabled={busy || !i} onClick={() => move(row, -1)}>
                  上移
                </button>
                <button disabled={busy || i === itinerary.length - 1} onClick={() => move(row, 1)}>
                  下移
                </button>
                <button
                  onClick={() => {
                    reset('挑选地点')
                    setReplace(row)
                    setSlot(
                      Math.max(
                        0,
                        day.slots.findIndex((s) => s.ids.includes(row.placeId)),
                      ),
                    )
                  }}
                >
                  替换
                </button>
                <button disabled={busy} onClick={() => patch(row, { visited: !row.visited, skipped: false })}>
                  {row.visited ? '撤销已去' : '已去'}
                </button>
                <button disabled={busy} onClick={() => patch(row, { skipped: !row.skipped, visited: false })}>
                  {row.skipped ? '恢复' : '跳过'}
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    commit(
                      rows.filter((r) => r.id !== row.id),
                      '已移除',
                    )
                  }
                >
                  移除
                </button>
                {nav && <a href={nav.app}>导航</a>}
              </div>
              {user.notes.find((n) => n.placeId === row.placeId)?.text}
            </article>
          )
        })}
      <div className="trip-dock">
        {message && (
          <div role="status">
            {message}
            {undo && (
              <button disabled={busy} onClick={() => commit(undo.before, '已撤销', true)}>
                撤销
              </button>
            )}
          </div>
        )}
        <button onClick={() => reset('时间轴')}>已选 {active.length} 处 · 时间轴</button>
        <Link to={'/map?day=' + date} state={{ fromPage: true }}>
          当天地图 →
        </Link>
      </div>
      <dialog className="detail-modal trip-detail" ref={modal} onClose={() => setSelected(undefined)}>
        {selected && chosen && (
          <>
            <div className="sheet-bar">
              <strong>{selected.area}</strong>
              <button className="round-control" aria-label="关闭详情" onClick={() => modal.current?.close()}>
                <Icon name="close" />
              </button>
            </div>
            <div className="sheet-scroll">
              <h2>{selected.name}</h2>
              <p>
                {current(selected.id)?.time || stopTime || slot.time} · {categoryLabel[selected.category]} · 建议{' '}
                {selected.minutes} 分钟
              </p>
              {catalog.ownPhotos.has(selected.id) && (
                <PhotoGallery
                  key={catalog.ownPhotos.get(selected.id)?.join()}
                  batchId="personal"
                  photoIds={catalog.ownPhotos.get(selected.id)!}
                />
              )}
              {selected.context && <p>图片参考 · {selected.context}</p>}
              <PhotoGallery key={selected.id} batchId={catalog.batchId} photoIds={selected.photos} />
              {selected.image && (
                <a href={selected.image} target="_blank" rel="noreferrer">
                  <img
                    className="trip-online"
                    src={selected.image}
                    alt={selected.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => e.currentTarget.removeAttribute('src')}
                  />
                  查看网络照片 ↗
                </a>
              )}
              <p>{selected.summary}</p>
              {selected.merchant !== undefined && trip.merchants && (
                <details>
                  <summary>查看商户收藏截图</summary>
                  <img src={trip.merchants} width="100%" alt="商户收藏原图" />
                </details>
              )}
              <p>{chosen.address ?? '位置待核对'}</p>
              <div className="trip-tools">
                <Link to={'/place/' + encodeURIComponent(selected.id)} state={{ fromPage: true }}>
                  完整攻略与定位
                </Link>
                {navigation && <a href={navigation.app}>导航</a>}
                {selected.source && (
                  <a href={selected.source} target="_blank" rel="noreferrer">
                    门店资料
                  </a>
                )}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const text = String(new FormData(e.currentTarget).get('note'))
                  try {
                    await savePlaceNote(selected.id, text)
                    setMessage('已保存备注')
                  } catch {
                    setMessage('保存失败，请重试')
                  }
                }}
              >
                <input
                  name="note"
                  placeholder="我的地点备注"
                  maxLength={4000}
                  defaultValue={user.notes.find((n) => n.placeId === selected.id)?.text}
                />
                <button>保存备注</button>
              </form>
              <details className="trip-import">
                <summary>补充本机照片</summary>
                <p>照片只保存在当前浏览器，个人行程备份不含照片。</p>
                <input
                  disabled={busy}
                  aria-label="补充地点照片"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void addPhoto(file, selected)
                  }}
                />
                {(catalog.ownPhotos.get(selected.id) ?? []).map((id, index) => (
                  <button
                    key={id}
                    onClick={async () => {
                      if (!confirm('从本机移除第 ' + (index + 1) + ' 张补充照片？')) return
                      try {
                        await db.personalPhotos.delete(id)
                        setMessage('已移除本机照片')
                      } catch {
                        setMessage('删除失败，请重试')
                      }
                    }}
                  >
                    移除补图 {index + 1}
                  </button>
                ))}
              </details>
              <p role="status">{message}</p>
            </div>
            {actions(selected)}
          </>
        )}
      </dialog>
    </div>
  )
}
