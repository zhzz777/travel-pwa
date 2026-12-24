import { Icon } from './Icon'
import { useRef, useState } from 'react'
import { LocalPhoto } from './LocalPhoto'

export function PhotoGallery({ batchId, photoIds }: { batchId: string; photoIds: string[] }) {
  const [index, setIndex] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const viewer = useRef<HTMLDialogElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  if (!photoIds.length) return null
  const last = photoIds.length - 1
  const slide = (step: number) => setIndex((current) => Math.max(0, Math.min(last, current + step)))

  const view = (fullscreen: boolean) => (
    <div className="photo-view" onTouchStart={(event) => {
      const first = event.touches.length === 1 ? event.touches[0] : undefined
      touch.current = first ? { x: first.clientX, y: first.clientY } : null
    }} onTouchEnd={(event) => {
      const start = touch.current
      const end = event.changedTouches[0]
      touch.current = null
      if (!start || !end) return
      const horizontal = end.clientX - start.x
      // 可修改参数：向左右移动超过 40 像素且以水平移动为主时，切换照片。
      if (Math.abs(horizontal) > 40 && Math.abs(horizontal) > Math.abs(end.clientY - start.y) * 1.4) {
        slide(horizontal > 0 ? -1 : 1)
      }
    }} onTouchCancel={() => { touch.current = null }}>
      <LocalPhoto key={index} batchId={batchId} photoId={photoIds[index]} onOpen={fullscreen ? undefined : () => { setExpanded(true); viewer.current?.showModal() }} />
    </div>
  )
  const controls = <div className="gallery-controls">
    <button type="button" className="round-control" aria-label="上一张" disabled={!index} onClick={() => slide(-1)}><Icon name="previous" width="18" /></button>
    <span aria-live="polite">{index + 1} / {photoIds.length}</span>
    <button type="button" className="round-control" aria-label="下一张" disabled={index === last} onClick={() => slide(1)}><Icon name="next" width="18" /></button>
  </div>
  return <section className="photo-gallery" aria-label="攻略相册">
    {view(false)}
    <Icon name="expand" className="photo-zoom" width="18" height="18" />
    {last > 0 && controls}
    <dialog ref={viewer} className="photo-dialog" aria-label="照片预览" onClose={() => setExpanded(false)}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft') slide(-1)
        if (e.key === 'ArrowRight') slide(1)
      }}>
      <form method="dialog"><button className="round-control" aria-label="关闭照片"><Icon name="close" /></button></form>
      {expanded && view(true)}
      {last > 0 && controls}
    </dialog>
  </section>
}
