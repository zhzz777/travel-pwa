import { useEffect, useRef, useState } from 'react'
import { useOnline } from '../app/network'

// 可修改参数：切回页面检查更新的最短间隔，以及确认更新的等待上限。
const CHECK_INTERVAL_MS = 60_000
const APPLY_TIMEOUT_MS = 12_000

export default function PwaStatus() {
  const online = useOnline()
  const [waiting, setWaiting] = useState<ServiceWorker>()
  const [dismissed, setDismissed] = useState<ServiceWorker>()
  const [refresh, setRefresh] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const applyRequested = useRef(false)
  const applyTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const workers = navigator.serviceWorker
    const scope = new URL(import.meta.env.BASE_URL, window.location.origin)
    const script = new URL('sw.js', scope).href
    let hadController = workers.controller?.scriptURL === script
    let lastCheck = Date.now()
    let disposed = false
    let registration: ServiceWorkerRegistration | undefined
    let removeInstallingListener = () => {}

    const changed = () => {
      if (workers.controller?.scriptURL !== script) return
      if (applyRequested.current) {
        window.clearTimeout(applyTimer.current)
        window.location.reload()
      } else if (hadController) {
        // 另一标签页批准的更新仍由本标签页用户决定何时刷新。
        setWaiting(undefined)
        setRefresh(true)
      }
      hadController = true
    }

    const noticeWaiting = () => {
      if (!registration) return
      if (registration.waiting && workers.controller?.scriptURL === script) setWaiting(registration.waiting)
    }
    const observeInstalling = () => {
      removeInstallingListener()
      const installing = registration?.installing
      if (!installing) return
      const change = () => {
        if (installing.state === 'installed') noticeWaiting()
      }
      installing.addEventListener('statechange', change)
      removeInstallingListener = () => installing.removeEventListener('statechange', change)
      change()
    }
    const check = () => {
      if (!registration || !navigator.onLine || document.visibilityState !== 'visible') return
      if (Date.now() - lastCheck < CHECK_INTERVAL_MS) return
      lastCheck = Date.now()
      void registration.update().catch(() => undefined)
    }

    workers.addEventListener('controllerchange', changed)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    workers.register(script, { scope: scope.href, updateViaCache: 'none' }).then((result) => {
      if (disposed) return
      registration = result
      noticeWaiting()
      observeInstalling()
      registration.addEventListener('updatefound', observeInstalling)
    }).catch(() => {
      if (!disposed && navigator.onLine) setError('离线资源未能准备，请联网后刷新页面重试。')
    })
    return () => {
      disposed = true
      window.clearTimeout(applyTimer.current)
      removeInstallingListener()
      registration?.removeEventListener('updatefound', observeInstalling)
      workers.removeEventListener('controllerchange', changed)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [])

  function applyUpdate() {
    if (refresh) {
      window.location.reload()
      return
    }
    if (!waiting || applying) return
    setApplying(true)
    setError('')
    applyRequested.current = true
    // 只有用户点确认才让等待中的 Workbox 接管当前页面。
    waiting.postMessage({ type: 'SKIP_WAITING' })
    applyTimer.current = window.setTimeout(() => {
      applyRequested.current = false
      setApplying(false)
      setError('更新尚未生效，可重新尝试。')
    }, APPLY_TIMEOUT_MS)
  }

  const showUpdate = refresh || (waiting && waiting !== dismissed)
  if (online && !showUpdate && !error) return null
  return <div className="pwa-status">
    {!online && <p role="status">当前离线。可查看已导入的攻略和地点，地图和导航需要联网。</p>}
    {error && <p role="status">{error}</p>}
    {showUpdate && <div className="pwa-update" role="region" aria-label="应用更新">
      <p role="status">{refresh ? '新版已准备好，请在保存当前编辑后刷新。' : '有新版本。保存当前编辑后即可更新。'}</p>
      <div className="action-row">
        <button className="button primary" onClick={applyUpdate} disabled={applying}>
          {applying ? '更新中…' : refresh ? '刷新页面' : '现在更新'}
        </button>
        {!refresh && <button className="button secondary" disabled={applying} onClick={() => setDismissed(waiting)}>稍后</button>}
      </div>
    </div>}
  </div>
}
