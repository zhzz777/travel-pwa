import { Link } from 'react-router-dom'
import type { ActiveBatch, LibraryStatus } from '../data/db'
import { LocalPhoto } from './LocalPhoto'

export function LibraryCounts({ active }: { active: ActiveBatch }) {
  const entries = [
    ['攻略', active.counts.guides], ['章节', active.counts.sections], ['照片', active.counts.photos],
    ['地点', active.counts.places], ['路线', active.counts.routes],
  ] as const
  return <dl className="library-counts">
    {entries.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
  </dl>
}

export function LibraryStatusCard({ library, preview = false }: { library: LibraryStatus; preview?: boolean }) {
  const { active, missingPlaces } = library
  if (!active) return null
  return <div className="library-status">
    <h2>已保存到本机</h2>
    <LibraryCounts active={active} />
    {missingPlaces > 0 && <p role="status">
      有 {missingPlaces} 个旧地点在新攻略中已找不到。相关收藏、备注和行程仍保留，需要重新关联。
    </p>}
    {preview && active.firstPhotoId && <LocalPhoto key={active.batchId} batchId={active.batchId} photoId={active.firstPhotoId} />}
    {preview && <Link className="button secondary" to="/import">更新攻略</Link>}
  </div>
}
