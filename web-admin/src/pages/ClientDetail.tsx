import { collection, doc, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { formatCurrency, formatDate, toMillis } from '../lib/format'
import { statusLabel, statusTone } from '../lib/status'
import type { ClientDoc, OrderDoc, ReceivableDoc } from '../types'

type ClientRow = { id: string; data: ClientDoc }
type OrderRow = { id: string; data: OrderDoc }
type ReceivableRow = { id: string; data: ReceivableDoc }

type ProductTrackingDoc = {
  productKey?: string
  productName?: string
  enabled?: boolean
  daysToRunOut?: number | null
  note?: string | null
  updatedAt?: number
}

type ProductStatsRow = {
  productKey: string
  productName: string
  purchases: number
  totalQty: number
  lastPurchaseAt?: number
  avgDaysBetween?: number
  tracking: ProductTrackingDoc
}

function makeProductKey(productId: string | undefined, productName: string | undefined) {
  const base = (productId && productId.trim()) || (productName && productName.trim()) || 'producto'
  return base.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 80)
}

function statusFromTracking(lastPurchaseAt?: number, daysToRunOut?: number | null, enabled?: boolean) {
  if (!enabled) return { label: 'Sin seguimiento', klass: 'info' }
  if (!lastPurchaseAt || typeof daysToRunOut !== 'number' || daysToRunOut <= 0) return { label: 'Configurar días', klass: 'warn' }

  const nextAt = lastPurchaseAt + daysToRunOut * 24 * 60 * 60 * 1000
  const remaining = Math.ceil((nextAt - Date.now()) / (24 * 60 * 60 * 1000))

  if (remaining < 0) return { label: `Vencido ${Math.abs(remaining)}d`, klass: 'danger' }
  if (remaining <= 2) return { label: `Próximo ${remaining}d`, klass: 'warn' }
  return { label: `En ${remaining}d`, klass: 'ok' }
}

export function ClientDetailPage() {
  const { id = '' } = useParams()

  const [client, setClient] = useState<ClientRow | null>(null)
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [receivables, setReceivables] = useState<ReceivableRow[]>([])
  const [trackingMap, setTrackingMap] = useState<Record<string, ProductTrackingDoc>>({})

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingKey, setSavingKey] = useState<string | null>(null)

  const [draftDays, setDraftDays] = useState<Record<string, number | ''>>({})
  const [draftEnabled, setDraftEnabled] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!id) return

    const unsubClient = onSnapshot(
      doc(db, 'clients', id),
      (snap) => {
        setClient(snap.exists() ? { id: snap.id, data: snap.data() as ClientDoc } : null)
        setLoading(false)
      },
      (e) => {
        setError(e.message)
        setLoading(false)
      },
    )

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('updatedAt', 'desc')),
      (snap) => {
        const rows = snap.docs
          .filter((d) => !d.id.startsWith('_'))
          .map((d) => ({ id: d.id, data: d.data() as OrderDoc }))
          .filter((r) => (r.data.clientId ?? '') === id)
        setOrders(rows)
      },
      (e) => setError(e.message),
    )

    const unsubReceivables = onSnapshot(
      query(collection(db, 'receivables'), orderBy('updatedAt', 'desc')),
      (snap) => {
        const rows = snap.docs
          .filter((d) => !d.id.startsWith('_'))
          .map((d) => ({ id: d.id, data: d.data() as ReceivableDoc }))
          .filter((r) => (r.data.clientId ?? '') === id)
        setReceivables(rows)
      },
      (e) => setError(e.message),
    )

    const unsubTracking = onSnapshot(
      collection(db, 'clients', id, 'productTracking'),
      (snap) => {
        const map: Record<string, ProductTrackingDoc> = {}
        snap.docs.forEach((d) => {
          map[d.id] = d.data() as ProductTrackingDoc
        })
        setTrackingMap(map)
      },
      (e) => setError(e.message),
    )

    return () => {
      unsubClient()
      unsubOrders()
      unsubReceivables()
      unsubTracking()
    }
  }, [id])

  const productStats = useMemo<ProductStatsRow[]>(() => {
    const byProduct = new Map<string, {
      productName: string
      purchases: number
      totalQty: number
      dates: number[]
    }>()

    for (const row of orders) {
      const orderDate = toMillis(row.data.createdAt) ?? toMillis(row.data.updatedAt)
      const lines = Array.isArray(row.data.lines) ? row.data.lines : []

      for (const line of lines) {
        const name = line.productName ?? 'Producto sin nombre'
        const key = makeProductKey(line.productId, name)
        const qty = Number(line.qty ?? line.quantity ?? 0)

        const curr = byProduct.get(key) ?? { productName: name, purchases: 0, totalQty: 0, dates: [] }
        curr.purchases += 1
        curr.totalQty += Number.isFinite(qty) ? qty : 0
        if (orderDate) curr.dates.push(orderDate)
        byProduct.set(key, curr)
      }
    }

    return [...byProduct.entries()].map(([productKey, v]) => {
      const dates = [...v.dates].sort((a, b) => a - b)
      const deltas: number[] = []
      for (let i = 1; i < dates.length; i += 1) {
        deltas.push((dates[i] - dates[i - 1]) / (24 * 60 * 60 * 1000))
      }
      const avgDaysBetween = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : undefined
      const lastPurchaseAt = dates.length ? dates[dates.length - 1] : undefined

      return {
        productKey,
        productName: v.productName,
        purchases: v.purchases,
        totalQty: v.totalQty,
        avgDaysBetween,
        lastPurchaseAt,
        tracking: trackingMap[productKey] ?? { enabled: false, daysToRunOut: null },
      }
    }).sort((a, b) => (b.lastPurchaseAt ?? 0) - (a.lastPurchaseAt ?? 0))
  }, [orders, trackingMap])

  const totals = useMemo(() => {
    const totalReceivable = receivables.reduce((acc, r) => acc + Number(r.data.amount ?? 0), 0)
    const totalPaid = receivables.reduce((acc, r) => acc + Number(r.data.paidAmount ?? 0), 0)
    const pending = totalReceivable - totalPaid
    const overdue = receivables.filter((r) => String(r.data.status ?? '').toLowerCase().includes('overdue')).length
    return { totalReceivable, totalPaid, pending, overdue }
  }, [receivables])

  async function saveTracking(product: ProductStatsRow) {
    const key = product.productKey
    const enabled = draftEnabled[key] ?? Boolean(product.tracking.enabled)
    const daysValue = draftDays[key]
    const daysToRunOut = typeof daysValue === 'number' ? daysValue : (typeof product.tracking.daysToRunOut === 'number' ? product.tracking.daysToRunOut : null)

    setSavingKey(key)
    try {
      await setDoc(doc(db, 'clients', id, 'productTracking', key), {
        productKey: key,
        productName: product.productName,
        enabled,
        daysToRunOut,
        updatedAt: Date.now(),
      }, { merge: true })
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <section>
      <PageHeader title="Detalle de cliente" subtitle={id} backTo="/clients" />
      <ListState loading={loading} error={error} empty={!loading && !error && !client} emptyText="Cliente no encontrado." />

      {client && (
        <>
          <div className="aq-client-hero">
            <div>
              <div className="aq-client-kicker">Ficha comercial</div>
              <h2>{client.data.name ?? client.data.businessName ?? 'Cliente sin nombre'}</h2>
              <p>{client.data.businessName ?? 'Sin razón social registrada'}</p>
              <div className="aq-client-tags">
                <span>Términos: {client.data.paymentTerms ?? '—'}</span>
                <span>Días de pago: {typeof client.data.daysToPay === 'number' ? client.data.daysToPay : '—'}</span>
                <span>Actualizado: {formatDate(client.data.updatedAt)}</span>
              </div>
            </div>
            <div className="aq-client-avatar">{(client.data.name ?? client.data.businessName ?? 'C').slice(0, 2).toUpperCase()}</div>
          </div>

          <div className="aq-client-metrics">
            <article><span>Límite de crédito</span><strong>{formatCurrency(client.data.creditLimit)}</strong></article>
            <article><span>Saldo actual cliente</span><strong>{formatCurrency(client.data.balance)}</strong></article>
            <article><span>Total CxC</span><strong>{formatCurrency(totals.totalReceivable)}</strong></article>
            <article><span>Pendiente / vencidas</span><strong>{formatCurrency(totals.pending)} · {totals.overdue}</strong></article>
          </div>

          <div className="aq-client-meta-row">
            <div><span className="material-symbols-outlined">phone</span>{client.data.phone ?? 'Sin teléfono'}</div>
            <div><span className="material-symbols-outlined">smartphone</span>{client.data.mobile ?? 'Sin celular'}</div>
            <div><span className="material-symbols-outlined">mail</span>{client.data.email ?? 'Sin correo'}</div>
            <div><span className="material-symbols-outlined">location_on</span>{client.data.address ?? 'Sin dirección'}</div>
            <div><span className="material-symbols-outlined">store</span>{client.data.businessType ?? 'Tipo —'}</div>
            <div><span className="material-symbols-outlined">shopping_cart</span>Pedidos: {orders.length}</div>
            <div><span className="material-symbols-outlined">inventory_2</span>Productos comprados: {productStats.length}</div>
            <div><span className="material-symbols-outlined">pin_drop</span>{typeof client.data.geo?.lat === 'number' && typeof client.data.geo?.lng === 'number' ? `${client.data.geo.lat.toFixed(5)}, ${client.data.geo.lng.toFixed(5)}` : 'Sin ubicación GPS'}</div>
          </div>

          <div className="aq-client-grid-2">
            <div className="aq-client-card">
              <div className="aq-client-card-head">
                <h3>Historial de productos comprados</h3>
                <span>Frecuencia + seguimiento</span>
              </div>
              <div className="aq-grid-header aq-client-products-header">
                <div>Producto</div><div>Última compra</div><div>Frecuencia</div><div>Seguimiento</div><div>Días agotamiento</div><div>Estado</div><div>Acción</div>
              </div>
              <ListState loading={false} error={null} empty={productStats.length === 0} emptyText="Sin compras con productos para este cliente." />
              {productStats.map((p) => {
                const enabled = draftEnabled[p.productKey] ?? Boolean(p.tracking.enabled)
                const daysToRunOut = draftDays[p.productKey] ?? (typeof p.tracking.daysToRunOut === 'number' ? p.tracking.daysToRunOut : '')
                const status = statusFromTracking(p.lastPurchaseAt, typeof daysToRunOut === 'number' ? daysToRunOut : null, enabled)

                return (
                  <div key={p.productKey} className="aq-grid-row aq-client-products-row">
                    <div><div className="aq-strong">{p.productName}</div><div className="aq-sub">Compras: {p.purchases} · Cantidad total: {p.totalQty}</div></div>
                    <div>{formatDate(p.lastPurchaseAt)}</div>
                    <div>{typeof p.avgDaysBetween === 'number' ? `${Math.round(p.avgDaysBetween)} días` : '—'}</div>
                    <div>
                      <label className="aq-client-check">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) => setDraftEnabled((s) => ({ ...s, [p.productKey]: e.target.checked }))}
                        />
                        <span>Activo</span>
                      </label>
                    </div>
                    <div>
                      <input
                        className="aq-input aq-client-days-input"
                        type="number"
                        min={1}
                        placeholder="Ej: 14"
                        value={daysToRunOut}
                        onChange={(e) => {
                          const raw = e.target.value
                          setDraftDays((s) => ({ ...s, [p.productKey]: raw === '' ? '' : Number(raw) }))
                        }}
                      />
                    </div>
                    <div><span className={`aq-status ${status.klass}`}>{status.label}</span></div>
                    <div>
                      <button className="aq-btn" disabled={savingKey === p.productKey} onClick={() => void saveTracking(p)}>
                        {savingKey === p.productKey ? 'Guardando...' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="aq-client-stack">
              <div className="aq-client-card">
                <div className="aq-client-card-head"><h3>Cuentas por cobrar</h3><Link to="/receivables">Ver todo</Link></div>
                <div className="aq-grid-header aq-client-cxc-header">
                  <div>UUID</div><div>Estado</div><div>Monto</div><div>Pagado</div><div>Vence</div>
                </div>
                <ListState loading={false} error={null} empty={receivables.length === 0} emptyText="Sin CxC para este cliente." />
                {receivables.slice(0, 6).map((r) => (
                  <div key={r.id} className="aq-grid-row aq-client-cxc-row">
                    <div className="aq-sub">{r.data.uuid ?? r.id}</div>
                    <div><span className={`aq-status ${statusTone(r.data.status)}`}>{statusLabel(r.data.status)}</span></div>
                    <div>{formatCurrency(r.data.amount)}</div>
                    <div>{formatCurrency(r.data.paidAmount)}</div>
                    <div>{formatDate(r.data.dueDate)}</div>
                  </div>
                ))}
              </div>

              <div className="aq-client-card">
                <div className="aq-client-card-head"><h3>Pedidos recientes</h3><Link to="/orders">Ver todo</Link></div>
                <div className="aq-grid-header aq-client-orders-header">
                  <div>ID</div><div>Estado</div><div>Total</div><div>Fecha</div><div>Detalle</div>
                </div>
                <ListState loading={false} error={null} empty={orders.length === 0} emptyText="Sin pedidos para este cliente." />
                {orders.slice(0, 6).map((o) => (
                  <div key={o.id} className="aq-grid-row aq-client-orders-row">
                    <div className="aq-sub">{o.data.uuid ?? o.id}</div>
                    <div><span className={`aq-status ${statusTone(o.data.status)}`}>{statusLabel(o.data.status)}</span></div>
                    <div>{formatCurrency(o.data.total)}</div>
                    <div>{formatDate(o.data.updatedAt ?? o.data.createdAt)}</div>
                    <div><Link to={`/orders/${o.id}`}>Abrir</Link></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
