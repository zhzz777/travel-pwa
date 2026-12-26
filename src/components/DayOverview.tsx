import { Link } from 'react-router-dom'
import type { Place } from '../data/schema'

export function DayOverview({ places }: { places: Place[] }) {
  const points = places.flatMap((p, i) =>
    p.status === 'verified'
      ? [{ id: p.id, name: p.name, number: i + 1, x: p.coord[0] * Math.cos((36 * Math.PI) / 180), y: p.coord[1] }]
      : [],
  )
  if (!points.length) return <p>核对地点位置后，这里会显示当天各站的相对位置。</p>
  // 青岛市区近似平面投影，保持南北和东西方向比例。
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const centerX = (Math.min(...xs) + Math.max(...xs)) / 2
  const centerY = (Math.min(...ys) + Math.max(...ys)) / 2
  const scale = Math.min(
    272 / Math.max(0.001, Math.max(...xs) - Math.min(...xs)),
    160 / Math.max(0.001, Math.max(...ys) - Math.min(...ys)),
  )
  const stops = points.map((p) => ({
    ...p,
    left: 160 + (p.x - centerX) * scale,
    top: 104 - (p.y - centerY) * scale,
  }))
  return (
    <section className="article-block">
      <h2>当天方位图</h2>
      <p className="source-note">上北下南 · 按行程编号，连线为直线。{places.length - points.length} 处待核对。</p>
      <svg viewBox="0 0 320 208" width="100%" aria-label="已核对站点的位置和顺序">
        <rect width="320" height="208" rx="14" fill="#e5eff3" />
        <polyline
          points={stops.map((p) => p.left + ',' + p.top).join(' ')}
          stroke="#438ca3"
          strokeWidth="2"
          strokeDasharray="5 4"
          fill="none"
        />
        {stops.map((p) => (
          <Link
            key={p.id}
            to={'/place/' + encodeURIComponent(p.id)}
            state={{ fromPage: true }}
            aria-label={p.name}
          >
            <circle cx={p.left} cy={p.top} r="14" fill="#006c97" stroke="white" strokeWidth="2" />
            <text x={p.left} y={p.top + 5} textAnchor="middle" fontSize="14" fill="white">
              {p.number}
            </text>
          </Link>
        ))}
      </svg>
    </section>
  )
}
