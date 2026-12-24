import { useCallback, useEffect, useRef, useState } from 'react'
import { AccessDenied, checkVersion, downloadPack, request } from '../data/cloud'
import { getLibraryStatus } from '../data/db'
import type { ActiveBatch } from '../data/db'

// 不修改 Dexie 表结构。设备授权只保留在本机，不参与个人资料备份。
const key = 'travel-pwa.cloud.v1'
type Session = { token: string; version?: string; batch?: string }
function session(): Session | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    return typeof value?.token === 'string' && /^[a-f0-9]{64}$/.test(value.token) ? value : null
  } catch { return null }
}

export function useCloud(enabled: boolean, install: (file: File) => Promise<ActiveBatch | undefined>) {
  const [linked, setLinked] = useState(() => !!session())
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const lastCheck = useRef(0)

  const sync = useCallback(async (code?: string) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    lastCheck.current = Date.now()
    try {
      let saved = session()
      if (code !== undefined) {
        if (!/^[a-f0-9]{24}$/.test(code)) { setStatus('请输入电脑生成的 24 位配对码。'); return }
        setStatus('正在验证设备…')
        const { token } = await (await request('/pair', code, 'POST')).json()
        if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new Error()
        saved = { token }
        localStorage.setItem(key, JSON.stringify(saved))
        setLinked(true)
      }
      if (!saved) return
      setStatus('正在检查云端版本…')
      const manifest = await checkVersion(saved.token)
      const before = (await getLibraryStatus()).active?.batchId
      if (before && saved.batch === before && saved.version === manifest.version) {
        setStatus('已是最新攻略')
        return
      }
      const file = await downloadPack(saved.token, manifest, percent => setStatus('正在下载攻略 ' + percent + '%'))
      // 下载期间如其他标签页已换包或解除授权，放弃这次提交。
      if (session()?.token !== saved.token || before !== (await getLibraryStatus()).active?.batchId) {
        setStatus('本机资料已变化，请重新检查。')
        return
      }
      setStatus('正在保存到本机…')
      const result = await install(file)
      if (!result) { setStatus('未完成同步，请重试。'); return }
      if (session()?.token === saved.token) {
        localStorage.setItem(key, JSON.stringify({ token: saved.token, version: manifest.version, batch: result.batchId }))
      }
      setStatus('已同步，可离线查看图文。')
    } catch (error) {
      if (error instanceof AccessDenied) {
        localStorage.removeItem(key)
        setLinked(false)
        setStatus(code ? '配对码无效、已使用或已过期，请重新获取。' : '授权已失效，请重新配对。')
      } else setStatus('暂时无法同步，请检查网络后重试。本机已有攻略仍可用。')
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [install])

  useEffect(() => {
    if (!enabled || !linked) return
    const check = () => {
      // 可修改参数：切回前台时，距上次检查至少 15 分钟才自动请求版本。
      if (document.visibilityState === 'visible' && Date.now() - lastCheck.current > 900_000) void sync()
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [enabled, linked, sync])

  function disconnect() {
    localStorage.removeItem(key)
    setLinked(false)
    setStatus('已关闭本机自动同步。本地攻略仍然保留。')
  }
  return { linked, status, busy, sync, disconnect }
}
export type CloudControls = ReturnType<typeof useCloud>
