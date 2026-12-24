import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Icon } from './Icon'

export function BackButton({ to }: { to: string }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  return <button className="button secondary back" onClick={() =>
    state?.fromPage ? navigate(-1) : navigate(to, { replace: true })}>
    <Icon name="back" width="18" height="18" /> 返回
  </button>
}

export function ArticleLink({ to, title, subtitle, background }: { background?: ReturnType<typeof useLocation>; to: string; title: string; subtitle?: string }) {
  return <Link className="entry" to={to} state={{ fromPage: true, background }}>
    <span><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span>
    <Icon name="arrow" width="18" height="18" />
  </Link>
}

export function CatalogSearch({ label, value, change }: {
  label: string; value: string; change: (value: string) => void
}) {
  return <label className="search">
    <Icon name="search" width="19" height="19" />
    <input type="search" aria-label={label} placeholder={label} value={value}
      onChange={(event) => change(event.currentTarget.value)} />
  </label>
}
