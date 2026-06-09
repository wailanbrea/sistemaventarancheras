import { collection, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, onSnapshot } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { formatCurrency, formatDate } from '../lib/format'
import { getOrderTotal, transitionOrderStatus } from '../lib/orderOps'
import { nextActionsForStatus, normalizeOrderStatus, type OrderWorkflowStatus } from '../lib/orderWorkflow'
import { statusLabel, statusTone } from '../lib/status'
import type { ClientDoc, OrderDoc, OrderLineDoc } from '../types'

type SubRow = { id: string; data: OrderLineDoc }
type ProductDoc = { id?: string; name?: string; sku?: string }
type StatusHistoryDoc = {
  from?: string
  to?: string
  at?: number
  byName?: string
  reason?: string | null
}

export function OrderDetailPage() {
  const { id = '' } = useParams()
  const [order, setOrder] = useState<OrderDoc | null>(null)
  const [lines, setLines] = useState<SubRow[]>([])
  const [clients, setClients] = useState<Record<string, ClientDoc>>({})
  const [products, setProducts] = useState<Record<string, ProductDoc>>({})
  const [history, setHistory] = useState<Array<{ id: string; data: StatusHistoryDoc }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const unsubOrder = onSnapshot(doc(db, 'orders', id), (snap) => {
      if (!snap.exists()) {
        setOrder(null)
        setLoading(false)
        return
      }
      const data = snap.data() as OrderDoc
      setOrder(data)

      const embeddedLines: SubRow[] = []
      if (Array.isArray((data as any).lines)) embeddedLines.push(...(data as any).lines.map((line: any, idx: number) => ({ id: `line-${idx}`, data: line })))
      if (Array.isArray((data as any).items)) {
        embeddedLines.push(...(data as any).items.map((line: any, idx: number) => ({
          id: `item-${idx}`,
          data: { productId: line.productId, productName: line.productName, qty: line.qty ?? line.quantity, price: line.price ?? line.unitPrice, subtotal: line.subtotal },
        })))
      }
      if (embeddedLines.length > 0) setLines(embeddedLines)
      setLoading(false)
    }, (e) => { setError(e.message); setLoading(false) })

    const unsubLines = onSnapshot(collection(db, 'orders', id, 'lines'), (snap) => {
      if (snap.size > 0) setLines(snap.docs.map((d) => ({ id: d.id, data: d.data() as OrderLineDoc })))
    })

    const unsubClients = onSnapshot(collection(db, 'clients'), (snap) => {
      const map: Record<string, ClientDoc> = {}
      snap.docs.forEach((d) => { if (!d.id.startsWith('_')) map[d.id] = d.data() as ClientDoc })
      setClients(map)
    })

    const unsubProducts = onSnapshot(collection(db, 'products'), (snap) => {
      const map: Record<string, ProductDoc> = {}
      snap.docs.forEach((d) => { if (!d.id.startsWith('_')) map[d.id] = d.data() as ProductDoc })
      setProducts(map)
    })

    const unsubHistory = onSnapshot(collection(db, 'orders', id, 'status_history'), (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, data: d.data() as StatusHistoryDoc }))
      rows.sort((a, b) => Number(b.data.at ?? 0) - Number(a.data.at ?? 0))
      setHistory(rows)
    })

    return () => { unsubOrder(); unsubLines(); unsubClients(); unsubProducts(); unsubHistory() }
  }, [id])

  const normalizedLines = useMemo(() => lines.map((line) => {
    const qty = line.data.qty ?? line.data.quantity
    const price = typeof line.data.price === 'number' ? line.data.price : undefined
    const subtotal = typeof line.data.subtotal === 'number' ? line.data.subtotal : typeof qty === 'number' && typeof price === 'number' ? qty * price : undefined
    const productId = line.data.productId
    const productName = line.data.productName ?? (productId ? products[productId]?.name : undefined) ?? productId ?? 'Producto sin nombre'
    const sku = productId ? products[productId]?.sku : undefined
    return { ...line, view: { productName, qty, price, subtotal, sku } }
  }), [lines, products])

  const clientName = useMemo(() => {
    if (!order) return '-'
    const cid = order.clientId ?? ''
    return order.clientName ?? clients[cid]?.name ?? clients[cid]?.businessName ?? (cid ? `Cliente ${cid}` : '-')
  }, [order, clients])

  const workflowStatus = useMemo(() => normalizeOrderStatus(order?.status), [order?.status])
  const availableActions = useMemo(() => nextActionsForStatus(workflowStatus), [workflowStatus])
  async function pushStatusTransition(to: OrderWorkflowStatus, reason?: string | null) {
    if (!order || saving) return

    setSaving(true)
    try {
      await transitionOrderStatus({
        db,
        orderDocId: id,
        order,
        to,
        reason: reason ?? null,
        source: 'order_detail',
        fallbackClientName: clientName,
      })
    } finally {
      setSaving(false)
    }
  }

  async function applyAction(to: OrderWorkflowStatus, requiresReason?: boolean) {
    let reason: string | null = null
    if (requiresReason) {
      reason = window.prompt('Motivo de este cambio de estado:')?.trim() ?? ''
      if (!reason) return
    }
    await pushStatusTransition(to, reason)
  }

  async function registerPayment() {
    if (!order || saving) return
    const orderUuid = String(order.uuid ?? id)
    const total = Number(getOrderTotal(order) ?? 0)
    const snap = await getDocs(query(collection(db, 'receivables'), where('orderUuid', '==', orderUuid)))
    if (snap.empty) {
      window.alert('Este pedido no tiene cuenta por cobrar. Factura primero el pedido.')
      return
    }

    const current = snap.docs[0]
    const data = current.data() as any
    const paid = Number(data.paidAmount ?? 0)
    const pending = Math.max(0, total - paid)
    const raw = window.prompt(`Monto a registrar. Pendiente actual: ${pending.toFixed(2)}`, pending.toFixed(2))
    if (!raw) return

    const amount = Number(raw)
    if (!Number.isFinite(amount) || amount <= 0) return

    const now = Date.now()
    const nextPaid = Number((paid + amount).toFixed(2))
    const nextStatus = nextPaid >= total ? 'paid' : 'partial'

    await updateDoc(doc(db, 'receivables', current.id), {
      paidAmount: nextPaid,
      status: nextStatus,
      updatedAt: now,
      updatedAtServer: serverTimestamp(),
    })

    await setDoc(doc(db, 'receivables', current.id, 'payments', `PAY-${now}`), {
      uuid: `PAY-${now}`,
      amount,
      method: 'manual',
      createdAt: now,
      note: 'Abono registrado desde detalle de pedido',
    })

    await pushStatusTransition(nextPaid >= total ? 'closed' : 'partial_collection')
  }

  return (
    <section>
      <PageHeader title="Detalle de pedido" subtitle={id} backTo="/orders" />
      <ListState loading={loading} error={error} empty={!loading && !error && !order} emptyText="Pedido no encontrado." />
      {order && (
        <>
          <div className="aq-order-detail-top">
            <div className="aq-order-detail-main">
              <h3>{clientName}</h3>
              <p>ID pedido: {(order as any).id ?? order.uuid ?? id}</p>
              <div className="aq-order-detail-meta">
                <span>Estado: <strong><span className={`aq-status ${statusTone(order.status)}`}>{statusLabel(order.status)}</span></strong></span>
                <span>Pago: <strong>{order.paymentType ?? (order as any).paymentMethod ?? '-'}</strong></span>
                <span>Actualizado: <strong>{formatDate((order as any).updatedAt ?? (order as any).createdAt)}</strong></span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                {availableActions.map((a) => (
                  <button key={a.to} className="aq-btn" disabled={saving} onClick={() => void applyAction(a.to, a.requiresReason)}>
                    {a.label}
                  </button>
                ))}
                {(workflowStatus === 'invoiced' || workflowStatus === 'partial_collection') && (
                  <button className="aq-btn aq-btn-primary" disabled={saving} onClick={() => void registerPayment()}>
                    Registrar pago
                  </button>
                )}
              </div>
              <div className="aq-order-note">{order.observation ?? (order as any).notes ?? 'Sin observaciones.'}</div>
            </div>
            <aside className="aq-order-detail-summary">
              <h4>Resumen</h4>
              <div><span>Total</span><strong>{formatCurrency(getOrderTotal(order))}</strong></div>
              <div><span>Lineas</span><strong>{normalizedLines.length}</strong></div>
              <div><span>Flujo</span><strong>{statusLabel(workflowStatus)}</strong></div>
            </aside>
          </div>

          <div className="aq-orders-table-card" style={{ marginTop: 14 }}>
            <div className="aq-orders-table-head"><h3>Lineas del pedido</h3></div>
            <div className="aq-grid-header aq-order-line-header">
              <div>Producto</div><div>SKU</div><div>Cantidad</div><div>Precio</div><div>Subtotal</div>
            </div>
            <ListState loading={false} error={null} empty={normalizedLines.length === 0} emptyText="Este pedido no tiene lineas registradas." />
            {normalizedLines.map((line) => (
              <div key={line.id} className="aq-grid-row aq-order-line-row">
                <div className="aq-strong">{line.view.productName}</div>
                <div>{line.view.sku ?? '-'}</div>
                <div>{typeof line.view.qty === 'number' ? line.view.qty : '-'}</div>
                <div>{formatCurrency(line.view.price)}</div>
                <div className="aq-strong">{formatCurrency(line.view.subtotal)}</div>
              </div>
            ))}
          </div>

          <div className="aq-orders-table-card" style={{ marginTop: 14 }}>
            <div className="aq-orders-table-head"><h3>Historial de estado</h3></div>
            <div className="aq-grid-header" style={{ gridTemplateColumns: '.9fr .9fr 1fr 1fr 1.4fr' }}>
              <div>Desde</div><div>Hacia</div><div>Fecha</div><div>Usuario</div><div>Motivo</div>
            </div>
            <ListState loading={false} error={null} empty={history.length === 0} emptyText="Sin cambios de estado registrados." />
            {history.map((h) => (
              <div key={h.id} className="aq-grid-row" style={{ gridTemplateColumns: '.9fr .9fr 1fr 1fr 1.4fr' }}>
                <div>{statusLabel(h.data.from)}</div>
                <div><span className={`aq-status ${statusTone(h.data.to)}`}>{statusLabel(h.data.to)}</span></div>
                <div>{formatDate(h.data.at)}</div>
                <div>{h.data.byName ?? '-'}</div>
                <div>{h.data.reason ?? '-'}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}






