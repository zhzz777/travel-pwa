import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from './Icon'

export function PlaceSheet({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const start = useRef<number | null>(null)
  const navigate = useNavigate()
  const dismiss = () => navigate(-1)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="detail-modal" aria-label="地点详情"
    onCancel={event => { event.preventDefault(); dismiss() }}
    onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
    <div className="sheet-bar" onTouchCancel={() => { start.current = null }} onTouchStart={e => { start.current = e.touches[0].clientY }}
      onTouchEnd={e => {
        // 仅在顶部把手下拉关闭，避免与图文纵向滚动冲突。
        if (start.current !== null && e.changedTouches[0].clientY - start.current > 55) dismiss()
        start.current = null
      }}>
      <span className="grabber" />
      <button className="round-control" aria-label="返回" onClick={dismiss}><Icon name="close" /></button>
    </div>
    <div className="sheet-scroll">{children}</div>
  </dialog>
}
