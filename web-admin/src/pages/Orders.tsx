import { collection, deleteDoc, onSnapshot, writeBatch, doc } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useClientsRealtime, useOrdersRealtime, useUsersRealtime } from '../hooks/useRealtimeCollections'
import { formatCurrency, formatDate } from '../lib/format'
import { downloadCsv } from '../lib/csv'
import { getOrderTotal } from '../lib/orderOps'
import { normalizeOrderStatus } from '../lib/orderWorkflow'
import { statusLabel, statusTone } from '../lib/status'
import { recordSyncChange, stampSyncMeta } from '../lib/sync'
import type { ClientDoc, OrderDoc, UserDoc } from '../types'

type Row = { id: string; data: OrderDoc }
type ProductDoc = { name?: string; sku?: string; price?: number; salePrice?: number }

type NewOrderForm = {
  clientId: string
  sellerId: string
  status: string
  paymentType: string
  observation: string
}

type DraftLine = {
  productId: string
  qty: number
  price: number
}

function normalizeOrderId(row: Row) {
  return row.data.uuid ?? (row.data as any).id ?? row.id
}



export function OrdersPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [clients, setClients] = useState<Record<string, ClientDoc>>({})
  const [vendors, setVendors] = useState<Record<string, UserDoc>>({})
  const [products, setProducts] = useState<Record<string, ProductDoc>>({})
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sellerFilter, setSellerFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [savingOrder, setSavingOrder] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [params] = useSearchParams()
  const ordersRt = useOrdersRealtime()
  const clientsRt = useClientsRealtime()
  const usersRt = useUsersRealtime()

  const [newOrder, setNewOrder] = useState<NewOrderForm>({
    clientId: '',
    sellerId: '',
    status: 'pending_approval',
    paymentType: 'credito',
    observation: '',
  })

  const [draftLines, setDraftLines] = useState<DraftLine[]>([{ productId: '', qty: 1, price: 0 }])
  const [catalogQuery, setCatalogQuery] = useState('')

  useEffect(() => {
    const unsubProducts = onSnapshot(collection(db, 'products'), (snap) => {
      const map: Record<string, ProductDoc> = {}
      snap.docs.forEach((d) => {
        if (!d.id.startsWith('_')) map[d.id] = d.data() as ProductDoc
      })
      setProducts(map)
    })

    return () => {
      unsubProducts()
    }
  }, [])

  useEffect(() => {
    setRows(ordersRt.rows as Row[])
    setLoading(ordersRt.loading)
    setError(ordersRt.error)
  }, [ordersRt.rows, ordersRt.loading, ordersRt.error])

  useEffect(() => {
    const map: Record<string, ClientDoc> = {}
    ;(clientsRt.rows as Array<{ id: string; data: ClientDoc }>).forEach((r) => {
      map[r.id] = r.data
    })
    setClients(map)
  }, [clientsRt.rows])

  useEffect(() => {
    const map: Record<string, UserDoc> = {}
    ;(usersRt.rows as Array<{ id: string; data: UserDoc }>).forEach((r) => {
      if (String(r.data.role ?? '').toLowerCase().includes('vendor')) map[r.id] = r.data
    })
    setVendors(map)
  }, [usersRt.rows])

  useEffect(() => {
    const sq = params.get('q')
    if (sq) setQ(sq)
  }, [params])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => {
      const clientId = r.data.clientId ?? ''
      const clientName = r.data.clientName ?? clients[clientId]?.name ?? clients[clientId]?.businessName ?? ''
      const sellerId = r.data.sellerId ?? ''
      const status = normalizeOrderStatus(r.data.status)

      const matchQuery = !s || clientName.toLowerCase().includes(s) || normalizeOrderId(r).toLowerCase().includes(s)
      const matchStatus = !statusFilter || status === statusFilter
      const matchSeller = !sellerFilter || sellerId === sellerFilter
      return matchQuery && matchStatus && matchSeller
    })
  }, [rows, q, clients, statusFilter, sellerFilter])

  const totals = useMemo(() => {
    let pending = 0
    let approved = 0
    let daily = 0
    filtered.forEach((r) => {
      const s = normalizeOrderStatus(r.data.status)
      if (s === 'pending_approval') pending += 1
      if (s === 'approved' || s === 'in_route' || s === 'delivered' || s === 'invoiced' || s === 'closed') approved += 1
      daily += Number(getOrderTotal(r.data) ?? 0)
    })
    return { total: filtered.length, pending, approved, daily }
  }, [filtered])

  const computedTotal = useMemo(() => draftLines.reduce((acc, line) => acc + Number(line.qty || 0) * Number(line.price || 0), 0), [draftLines])

  const catalogProducts = useMemo(() => {
    const s = catalogQuery.trim().toLowerCase()
    const entries = Object.entries(products)
    if (!s) return entries
    return entries.filter(([id, p]) => (p.name ?? id).toLowerCase().includes(s) || String(p.sku ?? '').toLowerCase().includes(s) || id.toLowerCase().includes(s))
  }, [products, catalogQuery])

  function clearFilters() {
    setQ('')
    setStatusFilter('')
    setSellerFilter('')
  }

  function setLine(index: number, patch: Partial<DraftLine>) {
    setDraftLines((lines) => lines.map((l, i) => (i === index ? { ...l, ...patch } : l)))
  }

  function addLine() {
    setDraftLines((lines) => [...lines, { productId: '', qty: 1, price: 0 }])
  }

  function addProductToCart(productId: string) {
    const p = products[productId]
    const price = Number(p?.salePrice ?? p?.price ?? 0)
    setDraftLines((lines) => {
      const idx = lines.findIndex((l) => l.productId === productId)
      if (idx >= 0) return lines.map((l, i) => i === idx ? { ...l, qty: l.qty + 1 } : l)
      return [...lines.filter((l) => l.productId), { productId, qty: 1, price }]
    })
  }

  function removeLine(index: number) {
    setDraftLines((lines) => (lines.length <= 1 ? lines : lines.filter((_, i) => i !== index)))
  }

  async function createOrder() {
    if (!newOrder.clientId) return
    const normalized = draftLines
      .filter((l) => l.productId && Number(l.qty) > 0)
      .map((l) => {
        const product = products[l.productId]
        const qty = Number(l.qty)
        const price = Number(l.price)
        return {
          productId: l.productId,
          productName: product?.name ?? l.productId,
          qty,
          price,
          subtotal: qty * price,
        }
      })

    if (normalized.length === 0) return

    const now = Date.now()
    const client = clients[newOrder.clientId]

    setSavingOrder(true)
    try {
      const orderRef = doc(collection(db, 'orders'))
      const orderId = orderRef.id
      const payload = {
        uuid: `ORD-${now}`,
        clientId: newOrder.clientId,
        clientName: client?.name ?? client?.businessName ?? 'Cliente',
        sellerId: newOrder.sellerId || undefined,
        status: normalizeOrderStatus(newOrder.status),
        observation: newOrder.observation || null,
        paymentType: newOrder.paymentType,
        total: normalized.reduce((acc, l) => acc + l.subtotal, 0),
        lines: normalized,
        createdAt: now,
      }

      const batch = writeBatch(db)
      batch.set(orderRef, stampSyncMeta(payload as unknown as Record<string, unknown>, 'web-admin'))
      normalized.forEach((line, index) => {
        batch.set(doc(db, 'orders', orderId, 'lines', `line-${index + 1}`), {
          ...line,
          createdAt: now,
          updatedAt: now,
        })
      })
      await batch.commit()
      await recordSyncChange({ entity: 'orders', entityId: orderId, operation: 'create', actor: 'web-admin', payload: payload as unknown as Record<string, unknown> })

      setShowCreate(false)
      setNewOrder({ clientId: '', sellerId: '', status: 'pending_approval', paymentType: 'credito', observation: '' })
      setDraftLines([{ productId: '', qty: 1, price: 0 }])
    } finally {
      setSavingOrder(false)
    }
  }

  async function removeOrder(id: string, orderCode: string) {
    const ok = window.confirm(`¿Eliminar pedido "${orderCode}"? Esta acción no se puede deshacer.`)
    if (!ok) return
    setDeletingId(id)
    try {
      await deleteDoc(doc(db, 'orders', id))
      await recordSyncChange({ entity: 'orders', entityId: id, operation: 'delete', actor: 'web-admin', payload: { orderCode } })
    } finally {
      setDeletingId(null)
    }
  }

  function exportFilteredCsv() {
    const header = ['ID', 'Cliente', 'Vendedor', 'Estado', 'Total', 'Fecha']
    const data = filtered.map((r) => {
      const clientId = r.data.clientId ?? ''
      const clientName = r.data.clientName ?? clients[clientId]?.name ?? clients[clientId]?.businessName ?? ''
      const sellerName = vendors[r.data.sellerId ?? '']?.name ?? (r.data.sellerId ?? '')
      return [
        normalizeOrderId(r),
        clientName,
        sellerName,
        r.data.status ?? '',
        String(getOrderTotal(r.data) ?? 0),
        formatDate((r.data as any).updatedAt ?? (r.data as any).createdAt),
      ]
    })
    downloadCsv(`pedidos-${Date.now()}.csv`, [header, ...data])
  }

  return (
    <section>
      <PageHeader title="Pedidos" subtitle="Gestión comercial con datos en tiempo real" />

      <div className="aq-orders-filters-card">
        <div className="aq-orders-filter-head"><span className="material-symbols-outlined">tune</span><h3>Filtros avanzados</h3></div>
        <div className="aq-orders-filter-grid">
          <input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por cliente o ID de pedido" />
          <select className="aq-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Todos los estados</option>
            <option value="pending_approval">Pendiente aprobación</option>
            <option value="approved">Aprobado</option>
            <option value="in_route">En ruta</option>
            <option value="delivered">Entregado</option>
            <option value="invoiced">Facturado</option>
            <option value="partial_collection">Cobranza parcial</option>
            <option value="closed">Cerrado</option>
            <option value="rejected">Rechazado</option>
            <option value="cancelled">Cancelado</option>
          </select>
          <select className="aq-input" value={sellerFilter} onChange={(e) => setSellerFilter(e.target.value)}>
            <option value="">Todos los vendedores</option>
            {Object.entries(vendors).map(([id, user]) => <option key={id} value={id}>{user.name ?? user.email ?? id}</option>)}
          </select>
          <button className="aq-btn" onClick={clearFilters}>Limpiar</button>
        </div>
      </div>

      <div className="aq-orders-table-card">
        <div className="aq-orders-table-head">
          <h3>Listado de pedidos</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="aq-btn" onClick={exportFilteredCsv}>Exportar CSV</button>
            <button className="aq-btn aq-btn-primary" onClick={() => setShowCreate((v) => !v)}>Nuevo Pedido</button>
          </div>
        </div>

        {showCreate && (
          <div style={{ padding: 12, borderBottom: '1px solid #edf2f9', display: 'grid', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 2fr', gap: 8 }}>
              <select className="aq-input" value={newOrder.clientId} onChange={(e) => setNewOrder((s) => ({ ...s, clientId: e.target.value }))}>
                <option value="">Selecciona cliente</option>
                {Object.entries(clients).map(([id, c]) => <option key={id} value={id}>{c.name ?? c.businessName ?? id}</option>)}
              </select>
              <select className="aq-input" value={newOrder.sellerId} onChange={(e) => setNewOrder((s) => ({ ...s, sellerId: e.target.value }))}>
                <option value="">Sin vendedor</option>
                {Object.entries(vendors).map(([id, u]) => <option key={id} value={id}>{u.name ?? u.email ?? id}</option>)}
              </select>
              <select className="aq-input" value={newOrder.status} onChange={(e) => setNewOrder((s) => ({ ...s, status: e.target.value }))}>
                <option value="draft">Borrador</option>
                <option value="pending_approval">Pendiente aprobación</option>
                <option value="approved">Aprobado</option>
              </select>
              <input className="aq-input" placeholder="Observación" value={newOrder.observation} onChange={(e) => setNewOrder((s) => ({ ...s, observation: e.target.value }))} />
            </div>

            <div className="aq-panel" style={{ borderRadius: 10, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong>Catálogo de productos</strong>
                <input
                  className="aq-input"
                  style={{ maxWidth: 320 }}
                  placeholder="Buscar producto..."
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 8, maxHeight: 240, overflow: 'auto' }}>
                {catalogProducts.map(([pid, p]) => {
                  const price = Number(p.salePrice ?? p.price ?? 0)
                  return (
                    <div key={pid} className="aq-route-card" style={{ padding: 10 }}>
                      <div className="aq-strong">{p.name ?? pid}</div>
                      <div className="aq-sub">{p.sku ?? pid}</div>
                      <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{formatCurrency(price)}</span>
                        <button className="aq-btn" onClick={() => addProductToCart(pid)}>Agregar</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="aq-panel" style={{ borderRadius: 10 }}>
              <div className="aq-grid-header" style={{ gridTemplateColumns: '1.4fr .5fr .6fr .6fr .3fr' }}>
                <div>Producto</div><div>Cant.</div><div>Precio</div><div>Subtotal</div><div></div>
              </div>
              {draftLines.map((line, idx) => {
                const subtotal = Number(line.qty || 0) * Number(line.price || 0)
                return (
                  <div key={`line-${idx}`} className="aq-grid-row" style={{ gridTemplateColumns: '1.4fr .5fr .6fr .6fr .3fr' }}>
                    <select
                      className="aq-input"
                      value={line.productId}
                      onChange={(e) => {
                        const productId = e.target.value
                        const p = products[productId]
                        const price = Number(p?.salePrice ?? p?.price ?? 0)
                        setLine(idx, { productId, price })
                      }}
                    >
                      <option value="">Selecciona producto</option>
                      {Object.entries(products).map(([pid, p]) => (
                        <option key={pid} value={pid}>{p.name ?? pid}</option>
                      ))}
                    </select>
                    <input className="aq-input" type="number" min={1} value={line.qty} onChange={(e) => setLine(idx, { qty: Number(e.target.value) })} />
                    <input className="aq-input" type="number" min={0} step="0.01" value={line.price} onChange={(e) => setLine(idx, { price: Number(e.target.value) })} />
                    <div className="aq-strong">{formatCurrency(subtotal)}</div>
                    <button className="aq-icon-danger" title="Quitar línea" aria-label="Quitar línea" onClick={() => removeLine(idx)}>×</button>
                  </div>
                )
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="aq-btn" onClick={addLine}>Agregar línea</button>
                <select className="aq-input" value={newOrder.paymentType} onChange={(e) => setNewOrder((s) => ({ ...s, paymentType: e.target.value }))}>
                  <option value="credito">Crédito</option>
                  <option value="contado">Contado</option>
                </select>
              </div>
              <div className="aq-strong">Total: {formatCurrency(computedTotal)}</div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'end' }}>
              <button className="aq-btn" onClick={() => setShowCreate(false)}>Cancelar</button>
              <button className="aq-btn aq-btn-primary" disabled={savingOrder} onClick={() => void createOrder()}>{savingOrder ? 'Guardando...' : 'Guardar Pedido'}</button>
            </div>
          </div>
        )}

        <div className="aq-grid-header aq-orders-grid-header">
          <div>ID / Cliente</div><div>Fecha</div><div>Monto</div><div>Estado</div><div>Acciones</div>
        </div>
        <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin pedidos." />
        {!loading && !error && filtered.map((r) => {
          const clientId = r.data.clientId ?? ''
          const clientName = r.data.clientName ?? clients[clientId]?.name ?? clients[clientId]?.businessName ?? `Cliente ${clientId || 'sin id'}`
          const total = getOrderTotal(r.data)
          const updatedAt = (r.data as any).updatedAt ?? (r.data as any).createdAt
          const oid = normalizeOrderId(r)
          return (
            <div key={r.id} className="aq-grid-row aq-orders-grid-row">
              <div><div className="aq-orders-order-id">#{oid.slice(0, 12)}</div><div className="aq-sub">{clientName}</div></div>
              <div>{formatDate(updatedAt)}</div>
              <div className="aq-strong">{formatCurrency(total)}</div>
              <div><span className={`aq-status ${statusTone(r.data.status)}`}>{statusLabel(r.data.status)}</span></div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Link to={`/orders/${r.id}`} className="aq-orders-link">Ver detalle</Link><button className="aq-icon-danger" title="Eliminar" aria-label="Eliminar" disabled={deletingId === r.id} onClick={() => void removeOrder(r.id, oid)}>×</button></div>
            </div>
          )
        })}
      </div>

      <div className="aq-orders-stats-grid">
        <article className="aq-orders-stat"><span>Total</span><strong>{totals.total}</strong></article>
        <article className="aq-orders-stat"><span>Pendientes</span><strong>{totals.pending}</strong></article>
        <article className="aq-orders-stat"><span>Aprobados/Facturados</span><strong>{totals.approved}</strong></article>
        <article className="aq-orders-stat"><span>Ventas mostradas</span><strong>{formatCurrency(totals.daily)}</strong></article>
      </div>
    </section>
  )
}








