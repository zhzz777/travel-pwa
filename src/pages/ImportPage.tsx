import type { CloudControls } from '../app/useCloud'
import { Link } from 'react-router-dom'
import { CoastIllustration } from '../components/CoastIllustration'
import { Icon } from '../components/Icon'
import { LibraryStatusCard } from '../components/LibraryStatus'
import type { LibraryStatus } from '../data/db'
import type { ImportProgress } from '../data/importer'

export function ImportPage({ cloud, library, progress, error, onImport }: {
  cloud: CloudControls
  library?: LibraryStatus
  progress: ImportProgress | null
  error: string | null
  onImport: (file: File) => void
}) {
  const busy = progress !== null || cloud.busy
  return <section aria-labelledby="import-title" className="import-page">
    <div className="import-hero">
      <CoastIllustration />
      <svg className="hero-route" viewBox="0 0 400 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M56 192C86 179 78 127 120 118S167 129 171 88s53-38 65-58" fill="none" stroke="#08758a" strokeWidth="3" strokeDasharray="4 7" strokeLinecap="round"/>
        <circle cx="56" cy="192" r="6" fill="#fff" stroke="#08758a" strokeWidth="3"/>
      </svg>
      <span className="hero-pin"><Icon name="pin" width="29" height="29" /></span>
      <span className="hero-label">青岛 · 海岸示意</span>
    </div>
    <div className="import-content">
      <h1 id="import-title">我的青岛攻略</h1>
      <p>把收藏的景点、咖啡和行程放在一起，出门时随手翻看。</p>
      {library?.active && <LibraryStatusCard library={library} />}
      <section className="sync-card" aria-label="公开攻略">
        <h2><Icon name="book" width="18" />青岛公开攻略</h2>
        <p>{library?.active ? '收藏、备注和行程只保存在当前设备。' : '首次打开会自动下载约 35 MB，保存后可离线浏览图文。'}</p>
        <p role="status">{cloud.status || (!navigator.onLine ? '当前离线，请联网后重试。' : '')}</p>
        {!busy && <button type="button" className="button primary" onClick={cloud.refresh}>
          {!cloud.automatic ? '恢复公开同步' : library?.active ? '检查更新' : '重新下载'}
        </button>}
      </section>
      {library?.active && cloud.automatic && <p>手动导入其他攻略会暂停自动更新。</p>}
      <label className="import-file">
        <span className="tile-icon"><Icon name="upload" /></span>
        <span><strong>{library?.active ? '选择新版攻略文件' : '选择攻略文件'}</strong><small>JSON · 从「文件」中选取</small></span>
        <input type="file" accept=".json,application/json" aria-label="选择攻略文件" disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            // 重置选择器，允许用户重新选取同一个文件。
            event.currentTarget.value = ''
            if (file) onImport(file)
          }} />
      </label>
      {progress && <div className="import-progress" role="status">
        {progress.phase === 'reading' ? '正在检查攻略包…' :
          '正在保存攻略，照片 ' + progress.done + ' / ' + progress.total}
        <progress aria-label="导入进度" max={progress.total || 1} value={progress.total ? progress.done : undefined} />
      </div>}
      {error && <p className="import-error" role="alert">{error}</p>}
      {!busy && <Link className="button secondary import-demo" to="/map?demo=1">
        体验演示 <Icon name="arrow" width="18" height="18" />
      </Link>}
      <p className="privacy-note"><Icon name="lock" width="16" height="16" />导入后的资料保存在当前设备。</p>
    </div>
  </section>
}
