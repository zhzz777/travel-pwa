import { useState } from 'react'
import type { FormEvent } from 'react'
import type { LocationOverride } from '../data/db'
import { confirmLocation, revokeLocation } from '../data/locationOverrides'
import type { LocationCandidate } from '../data/locationOverrides'
import type { Place } from '../data/schema'
import { candidateMarker, hasPoiSearch, searchQingdaoPlaces } from '../map/poiSearch'

export function LocationReview({ place, override, onPreview }: {
  place: Place; override?: LocationOverride; onPreview: (place: Place, candidate: LocationCandidate) => void
}) {
  const [query, setQuery] = useState(place.name)
  const [results, setResults] = useState<LocationCandidate[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const stale = Boolean(override && override.originalName !== place.name)
  const candidate = selected === null ? undefined : results[selected]

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSelected(null) // 每次查询都需要用户重新选择。
    setResults([])
    setBusy(true)
    try {
      const matches = await searchQingdaoPlaces(query)
      setResults(matches)
      if (!matches.length) setMessage('没有可用候选，请尝试按店名、分店或道路搜索。')
    } catch (err) {
      setError(err instanceof Error ? err.message : '搜索暂时不可用。')
    } finally { setBusy(false) }
  }

  async function changeLocation(keep: boolean) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (keep && candidate) await confirmLocation(place, candidate)
      else if (!keep) await revokeLocation(place.id)
      setSelected(null)
      setResults([])
      setMessage(keep ? '已保存核对位置。' : '已撤销本机确认。')
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法保存位置，请重试。')
    } finally { setBusy(false) }
  }

  return <section className="article-block location-review" aria-labelledby="location-review-title">
    <h2 id="location-review-title">位置核对</h2>
    {stale ? <p className="source-note">原确认名称为「{override?.originalName}」。攻略已改名，请重新核对。</p>
      : override && <p className="source-note">本机已确认「{override.poiName}」 · {override.checkedAt}</p>}
    {hasPoiSearch() ? <form onSubmit={search} className="action-row location-search">
      <label>搜索青岛地点<input value={query} onChange={(event) => {
        setQuery(event.currentTarget.value)
        setSelected(null)
        setResults([])
      }} disabled={busy} required /></label>
      <button className="button secondary" disabled={busy || !query.trim()}>搜索候选</button>
    </form> : <p>高德地点搜索尚未接入。待核对地点可先阅读、收藏或加入行程。</p>}
    {results.length > 0 && <fieldset className="location-candidates" disabled={busy}>
      <legend>选择候选位置</legend>
      {results.map((item, index) => <div key={index} className="location-candidate">
        <label>
          <input type="radio" name="candidate" checked={selected === index} onChange={() => setSelected(index)} />
          <span><strong>{item.poiName}</strong><small>{item.address}</small>
            <small>{item.coord.map((coord) => coord.toFixed(6)).join(', ')}</small></span>
        </label>
        <a className="button secondary" href={candidateMarker(item)} target="_blank" rel="noopener noreferrer">地图预览</a>
      </div>)}
      <div className="action-row">
        {place.status === 'pending' && <button type="button" className="button secondary" disabled={!candidate || busy}
          onClick={() => { if (candidate) onPreview(place, candidate) }}>在攻略地图显示候选</button>}
        <button type="button" className="button primary" disabled={!candidate || busy} onClick={() => changeLocation(true)}>确认位置</button>
      </div>
    </fieldset>}
    {override && <button className="button secondary" disabled={busy} onClick={() => changeLocation(false)}>撤销确认</button>}
    {busy && <p role="status">正在处理…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
