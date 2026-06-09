import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useOrdersRealtime, useUsersRealtime } from '../hooks/useRealtimeCollections'
import { formatCurrency, formatDate } from '../lib/format'
import { normalizeOrderStatus } from '../lib/orderWorkflow'
import { getOrderTotal, transitionOrderStatus } from '../lib/orderOps'
import { statusLabel, statusTone } from '../lib/status'
import type { OrderDoc, UserDoc } from '../types'

type OrderRow = { id: string; data: OrderDoc }

export function DeliveriesPage() {
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [users, setUsers] = useState<Record<string, UserDoc>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [params] = useSearchParams()
  const [savingId, setSavingId] = useState<string | null>(null)
  const ordersRt = useOrdersRealtime()
  const usersRt = useUsersRealtime()

  useEffect(() => {
    setOrders(ordersRt.rows as OrderRow[])
    setLoading(ordersRt.loading)
    setError(ordersRt.error)
  }, [ordersRt.rows, ordersRt.loading, ordersRt.error])

  useEffect(() => {
    const map: Record<string, UserDoc> = {}
    ;(usersRt.rows as Array<{ id: string; data: UserDoc }>).forEach((r) => {
      map[r.id] = r.data
    })
    setUsers(map)
  }, [usersRt.rows])

  useEffect(() => {
    const sq = params.get('q')
    if (sq) setQ(sq)
  }, [params])

  const items = useMemo(() => {
    const source = orders.filter((o) => {
      const s = normalizeOrderStatus(o.data.status)
      return s === 'approved' || s === 'in_route' || s === 'delivered'
    })
    const t = q.trim().toLowerCase()
    if (!t) return source
    return source.filter((o) => {
      const id = String(o.data.uuid ?? o.id).toLowerCase()
      const client = String(o.data.clientName ?? '').toLowerCase()
      const seller = String(users[o.data.sellerId ?? '']?.name ?? o.data.sellerId ?? '').toLowerCase()
      return id.includes(t) || client.includes(t) || seller.includes(t)
    })
  }, [orders, users, q])

  const metrics = useMemo(() => {
    const approved = items.filter((o) => normalizeOrderStatus(o.data.status) === 'approved').length
    const inRoute = items.filter((o) => normalizeOrderStatus(o.data.status) === 'in_route').length
    const delivered = items.filter((o) => normalizeOrderStatus(o.data.status) === 'delivered').length
    return { total: items.length, approved, inRoute, delivered }
  }, [items])

  async function advanceDelivery(row: OrderRow) {
    if (savingId) return
    const from = normalizeOrderStatus(row.data.status)
    const to = from === 'approved' ? 'in_route' : from === 'in_route' ? 'delivered' : null
    if (!to) return
    setSavingId(row.id)
    try {
      await transitionOrderStatus({
        db,
        orderDocId: row.id,
        order: row.data,
        to,
        source: 'deliveries_module',
        fallbackClientName: row.data.clientName ?? 'Cliente',
      })
    } finally {
      setSavingId(null)
    }
  }

  return (
    <section>
      <PageHeader title="Entregas" subtitle="Seguimiento de entregas asignadas" />

      <div className="aq-orders-stats-grid" style={{ marginBottom: 12 }}>
        <article className="aq-orders-stat"><span>Total entregas</span><strong>{metrics.total}</strong></article>
        <article className="aq-orders-stat"><span>Aprobadas</span><strong>{metrics.approved}</strong></article>
        <article className="aq-orders-stat"><span>En ruta</span><strong>{metrics.inRoute}</strong></article>
        <article className="aq-orders-stat"><span>Entregadas</span><strong>{metrics.delivered}</strong></article>
      </div>

      <div className="aq-filters" style={{ marginBottom: 10 }}>
        <input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por pedido, cliente o vendedor" />
      </div>

      <div className="aq-panel">
        <div className="aq-grid-header" style={{ gridTemplateColumns: '1fr 1fr .8fr .8fr .8fr .9fr 1fr' }}>
          <div>Pedido</div><div>Cliente</div><div>Vendedor</div><div>Total</div><div>Estado</div><div>Actualizado</div><div>Accion</div>
        </div>
        <ListState loading={loading} error={error} empty={!loading && items.length === 0} emptyText="Sin entregas asignadas." />
        {!loading && !error && items.map((row) => {
          const s = normalizeOrderStatus(row.data.status)
          const canAdvance = s === 'approved' || s === 'in_route'
          const actionText = s === 'approved' ? 'Iniciar ruta' : s === 'in_route' ? 'Marcar entregado' : 'Completada'
          return (
            <div key={row.id} className="aq-grid-row" style={{ gridTemplateColumns: '1fr 1fr .8fr .8fr .8fr .9fr 1fr' }}>
              <div><div className="aq-strong">{String(row.data.uuid ?? row.id)}</div><div className="aq-sub">ID doc: {row.id}</div></div>
              <div>{row.data.clientName ?? '-'}</div>
              <div>{users[row.data.sellerId ?? '']?.name ?? row.data.sellerId ?? '-'}</div>
              <div className="aq-strong">{formatCurrency(getOrderTotal(row.data))}</div>
              <div><span className={`aq-status ${statusTone(row.data.status)}`}>{statusLabel(row.data.status)}</span></div>
              <div>{formatDate((row.data as any).updatedAt ?? (row.data as any).createdAt)}</div>
              <div>
                <button className="aq-btn" disabled={!canAdvance || savingId === row.id} onClick={() => void advanceDelivery(row)}>
                  {savingId === row.id ? 'Guardando...' : actionText}
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}






