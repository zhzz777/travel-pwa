import type { ActiveBatch } from './db'
import { importErrorMessage, importFile } from './importer'
import type { ImportProgress } from './importer'

export type ImportReply =
  | { type: 'progress'; value: ImportProgress }
  | { type: 'complete'; active: ActiveBatch }
  | { type: 'error'; message: string }

self.addEventListener('message', async (event: MessageEvent<File>) => {
  const report = (reply: ImportReply) => self.postMessage(reply)
  try {
    // 文件和照片始终在 Worker 内处理，界面只接收计数和状态。
    const active = await importFile(event.data, (value) => report({ type: 'progress', value }))
    report({ type: 'complete', active })
  } catch (error) {
    report({ type: 'error', message: importErrorMessage(error) })
  }
})
