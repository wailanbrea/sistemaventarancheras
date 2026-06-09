import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { useReceivablesRealtime } from '../hooks/useRealtimeCollections'
import { formatCurrency, formatDate } from '../lib/format'
import { statusLabel } from '../lib/status'
import type { ReceivableDoc } from '../types'

type Row = { id: string; data: ReceivableDoc }

export function ReceivablesPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [params] = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 980 : false)
  const receivablesRt = useReceivablesRealtime()

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 980)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    setRows(receivablesRt.rows as Row[])
    setLoading(receivablesRt.loading)
    setError(receivablesRt.error)
  }, [receivablesRt.rows, receivablesRt.loading, receivablesRt.error])

  useEffect(() => {
    const sq = params.get('q')
    if (sq) setQ(sq)
  }, [params])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return rows
    return rows.filter((r) => (r.data.clientName ?? '').toLowerCase().includes(s) || (r.data.uuid ?? r.id).toLowerCase().includes(s))
  }, [rows, q])

  return (
    <section>
      <PageHeader title="Cuentas por cobrar" subtitle="Seguimiento de cobros" />
      <div className="aq-filters"><input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por cliente o UUID" /></div>
      <div className="aq-panel">
        {!isMobile && (
          <div className="aq-grid-header" style={{ gridTemplateColumns: '1.2fr .7fr .7fr .7fr .8fr .8fr' }}>
            <div>Cliente / UUID</div><div>Estado</div><div>Monto</div><div>Pagado</div><div>Vence</div><div>Acción</div>
          </div>
        )}
        <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin cuentas por cobrar." />

        {!loading && !error && !isMobile && filtered.map((r) => (
          <div key={r.id} className="aq-grid-row" style={{ gridTemplateColumns: '1.2fr .7fr .7fr .7fr .8fr .8fr' }}>
            <div><div className="aq-strong">{r.data.clientName ?? '—'}</div><div className="aq-sub">{r.data.uuid ?? r.id}</div></div>
            <div>{statusLabel(r.data.status)}</div>
            <div>{formatCurrency(r.data.amount)}</div>
            <div>{formatCurrency(r.data.paidAmount)}</div>
            <div>{formatDate(r.data.dueDate)}</div>
            <div><Link to={`/receivables/${r.id}`}>Ver detalle</Link></div>
          </div>
        ))}

        {!loading && !error && isMobile && filtered.map((r) => (
          <article key={r.id} className="aq-detail-card" style={{ margin: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <div className="aq-strong">{r.data.clientName ?? '—'}</div>
                <div className="aq-sub">{r.data.uuid ?? r.id}</div>
              </div>
              <span className="aq-status info">{statusLabel(r.data.status)}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
              <div><div className="aq-sub">Monto</div><div>{formatCurrency(r.data.amount)}</div></div>
              <div><div className="aq-sub">Pagado</div><div>{formatCurrency(r.data.paidAmount)}</div></div>
              <div><div className="aq-sub">Pendiente</div><div>{formatCurrency(Number(r.data.amount ?? 0) - Number(r.data.paidAmount ?? 0))}</div></div>
              <div><div className="aq-sub">Vence</div><div>{formatDate(r.data.dueDate)}</div></div>
            </div>
            <div style={{ marginTop: 10 }}>
              <Link to={`/receivables/${r.id}`}>Ver detalle</Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
