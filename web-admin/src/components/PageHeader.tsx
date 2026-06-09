import { Link } from 'react-router-dom'

export function PageHeader({ title, subtitle, backTo }: { title: string; subtitle?: string; backTo?: string }) {
  return (
    <div className="aq-page-header">
      {backTo && (
        <Link to={backTo} className="aq-back-link">
          {'<- Volver'}
        </Link>
      )}
      <h1 className="aq-page-title">{title}</h1>
      {subtitle && <p className="aq-page-subtitle">{subtitle}</p>}
    </div>
  )
}
