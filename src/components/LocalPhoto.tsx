import { useEffect, useRef, useState } from 'react'
import { db } from '../data/db'

export function LocalPhoto({ batchId, photoId, expandable = false }: { batchId: string; photoId: string; expandable?: boolean }) {
  const [photo, setPhoto] = useState<{ url: string; caption: string }>()
  const [unavailable, setUnavailable] = useState(false)
  const viewer = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    let cancelled = false
    let url: string | undefined
    db.photos.get([batchId, photoId]).then((row) => {
      if (cancelled) return
      if (!row) {
        setUnavailable(true)
        return
      }
      url = URL.createObjectURL(row.blob)
      setPhoto({ url, caption: row.caption })
    }).catch(() => {
      if (!cancelled) setUnavailable(true)
    })
    return () => {
      cancelled = true
      // 退出页面或切换批次就释放预览 URL。
      if (url) URL.revokeObjectURL(url)
    }
  }, [batchId, photoId])

  if (unavailable) return <p className="photo-status">照片暂时无法预览。</p>
  if (!photo) return <p className="photo-status" role="status">正在读取照片…</p>
  const alt = photo.caption || '攻略照片'
  const image = <img src={photo.url} alt={alt} loading="lazy" decoding="async"
    onError={() => setUnavailable(true)} />
  return <figure className="local-photo">
    {expandable ? <>
      <button type="button" className="photo-open" aria-label="放大照片" onClick={() => viewer.current?.showModal()}>{image}</button>
      <dialog ref={viewer} className="photo-dialog" aria-label="照片预览">
        <form method="dialog"><button type="submit" className="button secondary">关闭照片</button></form>
        <img src={photo.url} alt={alt} loading="lazy" />
      </dialog>
    </> : image}
    {photo.caption && <figcaption>{photo.caption}</figcaption>}
  </figure>
}
