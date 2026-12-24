import { MAX_PACK_BYTES } from './schema'

// 只允许把设备凭据发送给固定的私有攻略服务，禁止跟随跳转。
const endpoint = 'https://travel-library.king132050.workers.dev'
export class AccessDenied extends Error {}

export async function request(path: string, credential: string, method = 'GET') {
  const response = await fetch(endpoint + path, {
    method, headers: { Authorization: 'Bearer ' + credential },
    cache: 'no-store', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(120_000),
  })
  if (response.status === 401 || response.status === 403) throw new AccessDenied()
  if (!response.ok) throw new Error('服务暂时不可用')
  return response
}

export type Manifest = { version: string; size: number }

export async function checkVersion(token: string): Promise<Manifest> {
  const data = await (await request('/version', token)).json()
  if (typeof data?.version !== 'string' || !/^[a-f0-9]{64}$/.test(data.version) ||
      !Number.isSafeInteger(data.size) || data.size < 1 || data.size > MAX_PACK_BYTES) {
    throw new Error('云端版本信息无效')
  }
  return data
}

export async function downloadPack(token: string, version: Manifest, progress: (percent: number) => void) {
  const response = await request('/pack/' + version.version, token)
  const reader = response.body?.getReader()
  if (!reader) throw new Error('下载失败')
  const bytes = new Uint8Array(version.size)
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (received + value.length > bytes.length) {
      await reader.cancel()
      throw new Error('文件过大')
    }
    bytes.set(value, received)
    received += value.length
    progress(Math.floor(received * 100 / bytes.length))
  }
  // 分段丢失、旧版本或损坏时，不启动本地替换事务。
  if (received !== bytes.length) throw new Error('文件不完整')
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('')
  if (hex !== version.version) throw new Error('攻略校验失败')
  return new File([bytes], 'cloud.private.json', { type: 'application/json' })
}
