import type { ActiveBatch } from './db'
import type { ImportProgress } from './importer'
import type { ImportReply } from './import.worker'
import { MAX_PACK_BYTES } from './schema'

export function importLocalFile(file: File, onProgress: (progress: ImportProgress) => void): Promise<ActiveBatch> {
  if (!file.size || file.size > MAX_PACK_BYTES) {
    return Promise.reject(new Error('请选择非空的 JSON 攻略包，大小上限为 ' + (MAX_PACK_BYTES / 1024 ** 2) + ' MiB。'))
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' })
    const fail = (message: string) => {
      worker.terminate()
      reject(new Error(message))
    }
    worker.onmessage = ({ data }: MessageEvent<ImportReply>) => {
      if (data.type === 'progress') onProgress(data.value)
      else if (data.type === 'error') fail(data.message)
      else {
        worker.terminate()
        resolve(data.active)
      }
    }
    worker.onerror = (event) => {
      event.preventDefault()
      fail('无法启动导入程序。请刷新页面后重试。')
    }
    worker.onmessageerror = () => fail('导入程序无法读取文件，请重新选择。')
    try {
      worker.postMessage(file)
    } catch {
      fail('无法读取所选文件，请重新选择。')
    }
  })
}
