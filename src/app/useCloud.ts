import { useCallback, useEffect, useRef, useState } from 'react'
import { checkVersion, downloadPack } from '../data/cloud'
import { getLibraryStatus } from '../data/db'
import type { ActiveBatch } from '../data/db'

// 升级时只保留版本号，不再使用配对码或设备令牌。
const key = 'travel-pwa.public.v1'
const legacy = 'travel-pwa.cloud.v1'
type Session = { version?: string; batch?: string; paused?: boolean }
function session(): Session {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem(legacy) ?? '{}')
    return { version: data.version, batch: data.batch, paused: data.paused === true }
  } catch { return {} }
}

export function useCloud(enabled: boolean, install: (file: File) => Promise<ActiveBatch | undefined>) {
  const [automatic, setAutomatic] = useState(() => !session().paused)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const lastCheck = useRef(0)

  const sync = useCallback(async () => {
    if (running.current) return
    running.current = true
    setBusy(true)
    lastCheck.current = Date.now()
    try {
      const saved = session()
      setStatus('正在检查云端版本…')
      const manifest = await checkVersion()
      const before = (await getLibraryStatus()).active?.batchId
      if (before && saved.batch === before && saved.version === manifest.version) {
        setStatus('已是最新攻略')
        return
      }
      const file = await downloadPack(manifest, percent => setStatus('正在下载攻略 ' + percent + '%'))
      // 下载期间如其他标签页已换包或暂停同步，放弃这次提交。
      if (session().paused || before !== (await getLibraryStatus()).active?.batchId) {
        setStatus('本机资料已变化，请重新检查。')
        return
      }
      setStatus('正在保存到本机…')
      const result = await install(file)
      if (!result) { setStatus('未完成同步，请重试。'); return }
      localStorage.setItem(key, JSON.stringify({ version: manifest.version, batch: result.batchId }))
      setStatus('已同步，可离线查看图文。')
    } catch {
      setStatus('暂时无法同步，请检查网络后重试。本机已有攻略仍可用。')
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [install])

  useEffect(() => {
    try { localStorage.removeItem(legacy) } catch { /* 隐私模式下使用本次会话。 */ }
    if (!enabled || !automatic) return
    const check = () => {
      // 可修改参数：切回前台时，距上次检查至少 15 分钟才自动请求版本。
      if (document.visibilityState === 'visible' && Date.now() - lastCheck.current > 900_000) void sync()
    }
    const timer = window.setTimeout(check, 0)
    document.addEventListener('visibilitychange', check)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', check) }
  }, [enabled, automatic, sync])

  function pause() {
    localStorage.setItem(key, JSON.stringify({ paused: true }))
    setAutomatic(false)
    setStatus('已保留手动导入的攻略。可随时恢复公开同步。')
  }
  function refresh() {
    if (!automatic) {
      localStorage.removeItem(key)
      setAutomatic(true)
    }
    void sync()
  }
  return { automatic, status, busy, refresh, pause }
}
export type CloudControls = ReturnType<typeof useCloud>
