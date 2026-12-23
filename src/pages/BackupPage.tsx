import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { BackButton } from '../components/CatalogControls'
import {
  createUserBackup, previewUserBackup, readBackupFile, restoreUserBackup, StaleBackupPreview,
} from '../data/backup'
import type { BackupChoice, BackupPreview } from '../data/backup'
import type { Catalog } from '../data/catalog'

const labels = {
  saved: '收藏', notes: '备注', plans: '行程', locationOverrides: '核对位置',
}

export function BackupPage({ catalog }: { catalog?: Catalog }) {
  const [preview, setPreview] = useState<BackupPreview>()
  const [choice, setChoice] = useState<BackupChoice>('local')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function download() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const data = await createUserBackup()
      const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url
      a.download = 'user-backup.private.json'
      document.body.append(a)
      a.click()
      a.remove()
      // 给浏览器留出读取 Blob 的时间，兼顾手机文件保存。
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
      setMessage('备份已交给浏览器保存。')
    } catch {
      setError('无法导出备份，请重试。')
    } finally { setBusy(false) }
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    setMessage('')
    setPreview(undefined)
    setChoice('local')
    try {
      setPreview(await previewUserBackup(await readBackupFile(file)))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取备份。')
    } finally { setBusy(false) }
  }

  async function restore() {
    if (!preview) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await restoreUserBackup(preview, choice)
      setPreview(undefined)
      setMessage('个人资料已恢复。')
    } catch (reason) {
      if (reason instanceof StaleBackupPreview) {
        setPreview(undefined)
        try {
          setPreview(await previewUserBackup(preview.backup))
          setChoice('local')
          setError(reason.message)
        } catch { setError('无法更新预览，请重新选择文件。') }
      } else setError('恢复失败，原有资料仍保留。请重试。')
    } finally { setBusy(false) }
  }

  return <section className="catalog-page">
    <BackButton to="/saved" />
    <h1>备份与恢复</h1>
    <p className="source-note">个人备份包含收藏、备注、行程和已核对位置。攻略和照片通过原攻略包导入。</p>
    <div className="action-row">
      <button className="button primary" onClick={download} disabled={busy}>导出个人备份</button>
      <label className="button secondary backup-picker">
        选择备份文件
        <input type="file" accept=".json,application/json" aria-label="选择备份文件" disabled={busy} onChange={readFile} />
      </label>
    </div>
    {preview && <section className="library-status backup-preview" aria-label="恢复预览">
      <h2>恢复预览</h2>
      <ul className="backup-counts">
        {Object.entries(labels).map(([key, label]) =>
          <li key={key}>{label} {preview.backup[key as keyof typeof labels].length} 条</li>)}
      </ul>
      {preview.conflicts.length ? <>
        <p className="source-note">发现 {preview.conflicts.length} 项差异。未重复的记录会合并，行程中独有的地点会追加到所选顺序后面。</p>
        <ul className="backup-conflicts">
          {preview.conflicts.map(({ kind, key }) => <li key={kind + ':' + key}>
            {labels[kind]} · {kind === 'plans' ? key : catalog?.placeById.get(key)?.name || '未匹配地点'}
          </li>)}
        </ul>
        <fieldset className="backup-choices" disabled={busy}>
          <legend>同一条记录有差异时</legend>
          <label><input type="radio" name="restore-choice" checked={choice === 'local'}
            onChange={() => setChoice('local')} /> 保留本机版本</label>
          <label><input type="radio" name="restore-choice" checked={choice === 'backup'}
            onChange={() => setChoice('backup')} /> 使用备份版本</label>
        </fieldset>
      </> : <p className="source-note">没有发现冲突，可以合并这份备份。</p>}
      <div className="action-row">
        <button className="button primary" disabled={busy} onClick={restore}>确认恢复</button>
        <button className="button secondary" disabled={busy} onClick={() => setPreview(undefined)}>取消恢复</button>
      </div>
    </section>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
