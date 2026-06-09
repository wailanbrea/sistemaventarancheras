import { collection, onSnapshot } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../firebase'
import { useOrdersRealtime, useReceivablesRealtime } from '../hooks/useRealtimeCollections'
import { formatCurrency, formatDate } from '../lib/format'
import { downloadCsv } from '../lib/csv'
import { statusLabel, statusTone } from '../lib/status'
import type { OrderDoc } from '../types'

type Metric = { label: string; value: string; note: string; tone: 'blue' | 'orange' | 'green'; badge: string }
type OrderRow = { id: string; data: OrderDoc }

function relativeTime(ts?: number) {
  if (!ts) return '—'
  const diff = Date.now() - ts
  const mins = Math.max(1, Math.floor(diff / 60000))
  if (mins < 60) return `Hace ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Hace ${hours} h`
  return `Hace ${Math.floor(hours / 24)} d`
}

function todayLabel() {
  return formatDate(Date.now())
}

export function Dashboard() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [metrics, setMetrics] = useState<Metric[]>([
    { label: 'Pedidos Totales Hoy', value: '0', note: 'Objetivo diario: 150 pedidos', tone: 'blue', badge: '+12.5%' },
    { label: 'Total por Cobrar', value: '$0.00', note: '0 facturas vencidas esta semana', tone: 'orange', badge: '-2.4%' },
    { label: 'Vendedores Activos', value: '0 / 0', note: 'En ruta', tone: 'green', badge: 'En Ruta' },
  ])
  const [orders, setOrders] = useState<OrderRow[]>([])
  const ordersRt = useOrdersRealtime()
  const receivablesRt = useReceivablesRealtime()

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'vendor_locations'), (snap) => {
      const active = snap.size
      const total = Math.max(active, 24)
      setMetrics((m) =>
        m.map((x) =>
          x.label === 'Vendedores Activos' ? { ...x, value: `${active} / ${total}` } : x,
        ),
      )
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    setOrders(ordersRt.rows as OrderRow[])
    setLoading(ordersRt.loading || receivablesRt.loading)
    setError(ordersRt.error || receivablesRt.error)
    setMetrics((m) =>
      m.map((x) =>
        x.label === 'Pedidos Totales Hoy' ? { ...x, value: String(ordersRt.rows.length) } : x,
      ),
    )
  }, [ordersRt.rows, ordersRt.loading, ordersRt.error, receivablesRt.loading, receivablesRt.error])

  useEffect(() => {
    const rows = receivablesRt.rows as Array<{ id: string; data: any }>
    const amount = rows.reduce((acc, d) => acc + Number(d.data?.amount ?? 0), 0)
    const overdue = rows.filter((d) => String(d.data?.status ?? '').toLowerCase() === 'overdue').length
    setMetrics((m) =>
      m.map((x) =>
        x.label === 'Total por Cobrar'
          ? { ...x, value: formatCurrency(amount), note: `${overdue} facturas vencidas esta semana` }
          : x,
      ),
    )
  }, [receivablesRt.rows])

  const recentOrders = useMemo(() => orders.slice(0, 4), [orders])

  function exportDashboardReport() {
    const header = ['ID', 'Cliente', 'Estado', 'Total', 'Actualizado']
    const body = orders.slice(0, 100).map((o) => [
      o.data.uuid ?? o.id,
      o.data.clientName ?? '',
      o.data.status ?? '',
      String(o.data.total ?? 0),
      formatDate(o.data.updatedAt ?? o.data.createdAt),
    ])
    downloadCsv(`dashboard-pedidos-${Date.now()}.csv`, [header, ...body])
  }

  if (loading) return <div className="aq-state">Cargando dashboard...</div>
  if (error) return <div className="aq-state error">Error: {error}</div>

  return (
    <section className="aq-dashboard">
      <div className="aq-dash-head">
        <div>
          <h2>Resumen de Rendimiento</h2>
          <p>Bienvenido de nuevo. Aqui esta lo que esta pasando en tu negocio hoy.</p>
        </div>
        <div className="aq-dash-head-actions">
          <button className="aq-btn">Hoy: {todayLabel()}</button>
          <button className="aq-btn aq-btn-primary" onClick={exportDashboardReport}>Exportar Informe</button>
        </div>
      </div>

      <div className="aq-dash-kpis">
        {metrics.map((m) => (
          <article key={m.label} className="aq-dash-kpi-card">
            <div className="aq-dash-kpi-top">
              <span className={`aq-dash-icon ${m.tone}`}>{m.tone === 'blue' ? 'PED' : m.tone === 'orange' ? 'CXC' : 'VEN'}</span>
              <span className={`aq-dash-badge ${m.tone}`}>{m.badge}</span>
            </div>
            <div className="aq-dash-kpi-label">{m.label}</div>
            <div className="aq-dash-kpi-value">{m.value}</div>
            <div className="aq-dash-kpi-note">{m.note}</div>
            {m.label === 'Vendedores Activos' && <div className="aq-dash-progress"><span style={{ width: '76%' }} /></div>}
          </article>
        ))}
      </div>

      <div className="aq-dash-mid">
        <div className="aq-dash-quick">
          <h3>Acciones Rapidas</h3>
          <Link className="aq-dash-quick-item" to="/orders">Ver Pedidos <span>›</span></Link>
          <Link className="aq-dash-quick-item" to="/receivables">Gestionar CxC <span>›</span></Link>
          <Link className="aq-dash-quick-item" to="/vendor-locations">Ver Ubicaciones <span>›</span></Link>
        </div>

        <div className="aq-dash-table">
          <div className="aq-dash-table-head">
            <h3>Pedidos Recientes</h3>
            <Link to="/orders">Ver todo el historial</Link>
          </div>
          <div className="aq-dash-table-grid aq-head">
            <div>ID Pedido</div><div>Cliente</div><div>Fecha</div><div>Total</div><div>Estado</div>
          </div>
          {recentOrders.map((row) => (
            <div key={row.id} className="aq-dash-table-grid">
              <div className="aq-strong">#{(row.data.uuid ?? row.id).slice(0, 10)}</div>
              <div>{row.data.clientName ?? '—'}</div>
              <div>{relativeTime(row.data.updatedAt)}</div>
              <div className="aq-strong">{formatCurrency(row.data.total)}</div>
              <div><span className={`aq-status ${statusTone(row.data.status)}`}>{statusLabel(row.data.status ?? 'pending')}</span></div>
            </div>
          ))}
          {recentOrders.length === 0 && <div className="aq-state">Sin pedidos recientes.</div>}
        </div>
      </div>

      <div className="aq-dash-bottom">
        <div className="aq-dash-chart">
          <div className="aq-dash-box-head">
            <h3>Tendencia de Ventas (7 dias)</h3>
            <button className="aq-btn">Esta semana</button>
          </div>
          <div className="aq-dash-chart-placeholder">LUN MAR MIE JUE VIE SAB DOM</div>
        </div>
        <div className="aq-dash-map">
          <div className="aq-dash-map-card">
            <h4>Estado de Rutas en Vivo</h4>
            <p>{metrics.find((m) => m.label === 'Vendedores Activos')?.value ?? '—'} vendedores detectados</p>
            <div>V1 V2 V3 +N</div>
          </div>
        </div>
      </div>
    </section>
  )
}
