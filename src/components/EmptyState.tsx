import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'

export function EmptyState({ icon, title, text, action = '前往导入' }: {
  icon: IconName; title: string; text: string; action?: string | null
}) {
  return <div className="empty-state">
    <span className="tile-icon"><Icon name={icon} /></span>
    <h2>{title}</h2>
    <p>{text}</p>
    {action && <Link className="button secondary" to="/import">{action}</Link>}
  </div>
}
