import type { AmapSdk } from './sdkTypes'

type VendorLoader = { load: (options: { key: string; version: string }) => Promise<unknown>; reset?: () => void }

declare global {
  interface Window {
    _AMapSecurityConfig?: { serviceHost: string }
  }
  interface ImportMetaEnv {
    readonly VITE_AMAP_KEY?: string
    readonly VITE_AMAP_SERVICE_HOST?: string
  }
}

// 可修改参数：SDK 版本和单次加载上限。Key 和代理地址来自本地或构建环境。
const SDK_VERSION = '2.0'
const LOAD_TIMEOUT_MS = 12000
let pending: Promise<AmapSdk> | undefined

export function mapConfig() {
  const key = import.meta.env.VITE_AMAP_KEY?.trim()
  const proxy = import.meta.env.VITE_AMAP_SERVICE_HOST?.trim()
  if (!key && !proxy) return { state: 'missing' } as const
  if (!key || !proxy || !/^[A-Za-z0-9_-]+$/.test(key)) return { state: 'invalid' } as const
  try {
    const address = new URL(proxy)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname)
    if (!(address.protocol === 'https:' || (import.meta.env.DEV && loopback && address.protocol === 'http:')) ||
      address.username || address.password || address.search || address.hash ||
      address.pathname !== '/_AMapService') return { state: 'invalid' } as const
    return { state: 'ready', key, serviceHost: address.href } as const
  } catch {
    return { state: 'invalid' } as const
  }
}

function loadWithDeadline(loader: VendorLoader, key: string) {
  return new Promise<unknown>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('高德地图加载超时，请检查网络后重试。')), LOAD_TIMEOUT_MS)
    Promise.resolve().then(() => loader.load({ key, version: SDK_VERSION })).then(resolve, reject)
      .finally(() => window.clearTimeout(timeout))
  })
}

export function loadAmapSdk(): Promise<AmapSdk> {
  if (pending) return pending
  const config = mapConfig()
  if (config.state !== 'ready') return Promise.reject(new Error('请配置高德 Web Key 和有效的代理地址。'))
  pending = (async () => {
    // 必须在 SDK 脚本载入前设置代理，只使用 serviceHost。
    window._AMapSecurityConfig = { serviceHost: config.serviceHost }
    const module = await import('@amap/amap-jsapi-loader')
    const loader: VendorLoader = 'default' in module ? module.default as VendorLoader : module
    try {
      const sdk = await loadWithDeadline(loader, config.key) as Partial<AmapSdk> | undefined
      if (!sdk || typeof sdk.Map !== 'function') throw new Error()
      return sdk as AmapSdk
    } catch (error) {
      // 官方 Loader 失败后需要重置内部状态，避免点击重试仍返回上次的错误。
      loader.reset?.()
      for (const script of document.querySelectorAll<HTMLScriptElement>('script[src]')) {
        const src = new URL(script.src)
        if (src.origin === 'https://webapi.amap.com' && src.pathname === '/maps' &&
          src.searchParams.get('key') === config.key && src.searchParams.get('callback') === '___onAPILoaded') script.remove()
      }
      if (error instanceof Error && error.message === '高德地图加载超时，请检查网络后重试。') throw error
      throw new Error('高德地图加载失败。请检查网络、Web Key 和站点域名后重试。')
    }
  })().catch((error: unknown) => {
    pending = undefined
    if (error instanceof Error && error.message.startsWith('高德地图')) throw error
    throw new Error('高德地图加载失败，请刷新页面后重试。')
  })
  return pending
}
