import { useEffect, useState } from 'react'
import { db } from '../data/db'

export function LocalPhoto({ batchId, photoId, onOpen }: { batchId: string; photoId: string; onOpen?: () => void }) {
  const [photo, setPhoto] = useState<{ url: string; caption: string }>()
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    let cancelled = false
    let url: string | undefined
    const read = batchId === 'personal' ? db.personalPhotos.get(photoId) : db.photos.get([batchId, photoId])
    read.then((row) => {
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
    {onOpen ? <button type="button" className="photo-open" aria-label="放大照片" onClick={onOpen}>{image}</button> : image}
    {photo.caption && <figcaption>{photo.caption}</figcaption>}
  </figure>
}
