import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useInvoicesRealtime, useOrdersRealtime, useReceivablesRealtime } from '../hooks/useRealtimeCollections'
import { formatCurrency, formatDate } from '../lib/format'
import { buildProfessionalA4Html, printHtmlDocument, printPdfFromCandidates, resolvePdfEndpoint } from '../lib/pdf'
import { statusLabel, statusTone } from '../lib/status'

type InvoiceDoc = {
  uuid?: string
  orderUuid?: string
  clientId?: string
  clientName?: string
  subtotal?: number
  tax?: number
  total?: number
  status?: string
  issuedAt?: number
  updatedAt?: number
}

type OrderDocLite = {
  uuid?: string
  clientId?: string
  clientName?: string
  total?: number
  createdAt?: number
}

type ReceivableDocLite = {
  orderUuid?: string
  paidAmount?: number
}

type Row<T> = { id: string; data: T }

type InvoiceRowUi = {
  id: string
  orderId: string
  clientName: string
  clientRef: string
  issuedAt: number
  total: number
  paid: number
  pending: number
  status: string
}

const INVOICE_PDF_ENDPOINT =
  resolvePdfEndpoint(import.meta.env.VITE_INVOICE_PDF_ENDPOINT, 'invoice_pdf.php')

function buildInvoiceHtmlFallback(x: InvoiceRowUi) {
  return buildProfessionalA4Html({
    title: `Factura ${x.id}`,
    docLabel: 'FACTURA',
    docNumber: x.id,
    dateText: formatDate(x.issuedAt),
    status: statusLabel(x.status),
    clientName: x.clientName,
    seller: 'Web Admin',
    rows: [{ idx: 1, desc: 'Productos facturados', qty: '1', unit: formatCurrency(x.total), subtotal: formatCurrency(x.total) }],
    subtotalText: `RD$ ${(x.total / 1.18).toFixed(2)}`,
    taxText: `RD$ ${(x.total - x.total / 1.18).toFixed(2)}`,
    totalText: `RD$ ${x.total.toFixed(2)}`,
    paidText: `RD$ ${x.paid.toFixed(2)}`,
    pendingText: `RD$ ${x.pending.toFixed(2)}`,
    note: 'Gracias por su preferencia. Para cualquier consulta, estamos a la orden.',
  })
}

export function InvoicesPage() {
  const [invoiceRows, setInvoiceRows] = useState<Array<Row<InvoiceDoc>>>([])
  const [orderRows, setOrderRows] = useState<Array<Row<OrderDocLite>>>([])
  const [receivableRows, setReceivableRows] = useState<Array<Row<ReceivableDocLite>>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [selectedOrder, setSelectedOrder] = useState('')
  const [creating, setCreating] = useState(false)
  const invoicesRt = useInvoicesRealtime()
  const ordersRt = useOrdersRealtime()
  const receivablesRt = useReceivablesRealtime()

  useEffect(() => {
    setInvoiceRows(invoicesRt.rows as Array<Row<InvoiceDoc>>)
    setOrderRows(ordersRt.rows as Array<Row<OrderDocLite>>)
    setReceivableRows(receivablesRt.rows as Array<Row<ReceivableDocLite>>)
    setLoading(invoicesRt.loading || ordersRt.loading || receivablesRt.loading)
    setError(invoicesRt.error || ordersRt.error || receivablesRt.error)
  }, [
    invoicesRt.rows, invoicesRt.loading, invoicesRt.error,
    ordersRt.rows, ordersRt.loading, ordersRt.error,
    receivablesRt.rows, receivablesRt.loading, receivablesRt.error,
  ])

  const paidByOrder = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of receivableRows) {
      const key = String(r.data.orderUuid ?? '').trim()
      if (!key) continue
      m.set(key, Number((m.get(key) ?? 0) + Number(r.data.paidAmount ?? 0)))
    }
    return m
  }, [receivableRows])

  const items = useMemo<InvoiceRowUi[]>(() => {
    if (invoiceRows.length > 0) {
      return invoiceRows.map((r) => {
        const id = r.data.uuid ?? r.id
        const orderId = r.data.orderUuid ?? '—'
        const clientRef = r.data.clientId ? `ID Cliente: ${r.data.clientId}` : `Pedido: ${orderId}`
        const total = Number(r.data.total ?? 0)
        const paid = Number(paidByOrder.get(orderId) ?? 0)
        const status = String(r.data.status ?? (paid >= total && total > 0 ? 'paid' : 'issued'))
        return {
          id,
          orderId,
          clientName: r.data.clientName ?? r.data.clientId ?? '—',
          clientRef,
          issuedAt: r.data.issuedAt ?? r.data.updatedAt ?? Date.now(),
          total,
          paid,
          pending: Number(Math.max(0, total - paid).toFixed(2)),
          status,
        }
      })
    }

    return orderRows.map((o) => {
      const id = `FAC-${(o.data.uuid ?? o.id).slice(0, 8)}`
      const orderId = o.data.uuid ?? o.id
      const total = Number(o.data.total ?? 0)
      const paid = Number(paidByOrder.get(orderId) ?? 0)
      const status = paid >= total && total > 0 ? 'paid' : paid > 0 ? 'partial' : 'issued'
      const clientRef = o.data.clientId ? `ID Cliente: ${o.data.clientId}` : `Pedido: ${orderId}`
      return {
        id,
        orderId,
        clientName: o.data.clientName ?? o.data.clientId ?? '—',
        clientRef,
        issuedAt: o.data.createdAt ?? Date.now(),
        total,
        paid,
        pending: Number(Math.max(0, total - paid).toFixed(2)),
        status,
      }
    })
  }, [invoiceRows, orderRows, paidByOrder])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return items
    return items.filter((x) => x.id.toLowerCase().includes(s) || x.orderId.toLowerCase().includes(s) || x.clientName.toLowerCase().includes(s))
  }, [items, q])

  const totals = useMemo(() => {
    const total = filtered.reduce((a, x) => a + x.total, 0)
    const paid = filtered.reduce((a, x) => a + x.paid, 0)
    const pending = filtered.reduce((a, x) => a + x.pending, 0)
    return { total, paid, pending, count: filtered.length }
  }, [filtered])

  const invoiceOrderIds = useMemo(() => new Set(invoiceRows.map((x) => x.data.orderUuid).filter(Boolean) as string[]), [invoiceRows])
  const creatableOrders = useMemo(() => orderRows.filter((o) => (o.data.uuid ?? o.id) && !invoiceOrderIds.has(o.data.uuid ?? o.id)), [orderRows, invoiceOrderIds])

  async function createInvoiceFromOrder() {
    const order = creatableOrders.find((o) => (o.data.uuid ?? o.id) === selectedOrder)
    if (!order || creating) return
    setCreating(true)
    try {
      const now = Date.now()
      const orderUuid = order.data.uuid ?? order.id
      const total = Number(order.data.total ?? 0)
      await addDoc(collection(db, 'invoices'), {
        uuid: `FAC-${orderUuid.slice(0, 8).toUpperCase()}`,
        orderUuid,
        clientId: order.data.clientId ?? '',
        clientName: order.data.clientName ?? 'Cliente',
        subtotal: total,
        tax: 0,
        total,
        status: 'issued',
        issuedAt: now,
        updatedAt: now,
        createdAt: now,
        createdAtServer: serverTimestamp(),
      })
      setSelectedOrder('')
    } finally {
      setCreating(false)
    }
  }

  function buildInvoicePdfUrl(x: InvoiceRowUi) {
    const url = new URL(INVOICE_PDF_ENDPOINT, window.location.origin)
    url.searchParams.set('invoice', x.id)
    url.searchParams.set('client', x.clientName)
    url.searchParams.set('status', statusLabel(x.status))
    url.searchParams.set('subtotal', String(Number((x.total - Number((x.total * 0.18).toFixed(2))).toFixed(2))))
    url.searchParams.set('tax', String(Number((x.total * 0.18).toFixed(2))))
    url.searchParams.set('total', String(Number(x.total.toFixed(2))))
    return url.toString()
  }

  function printInvoice(x: InvoiceRowUi) {
    const pdfUrl = buildInvoicePdfUrl(x)
    const altUrl = pdfUrl.replace('/api/invoice_pdf.php', '/VentasRancheras/api/invoice_pdf.php')
    void printPdfFromCandidates([pdfUrl, altUrl]).catch((e) => {
      console.error('No se pudo imprimir PDF de factura:', e)
      printHtmlDocument(buildInvoiceHtmlFallback(x))
    })
  }

  async function shareInvoicePdfWhatsApp(x: InvoiceRowUi) {
    const text = `Factura ${x.id} · ${x.clientName} · Total ${formatCurrency(x.total)}`
    const pdfUrl = buildInvoicePdfUrl(x)
    const shareText = `${text}\nPDF: ${pdfUrl}`
    const nav = navigator as Navigator & { share?: (data: { text?: string; title?: string; url?: string }) => Promise<void> }

    if (nav.share) {
      await nav.share({ title: `Factura ${x.id}`, text: shareText, url: pdfUrl })
      return
    }

    window.open(pdfUrl, '_blank')
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank')
  }

  return (
    <section>
      <PageHeader title="Facturas" subtitle="Administración de facturas emitidas y su estado de cobro" />

      <div className="aq-orders-stats-grid" style={{ marginBottom: 12 }}>
        <article className="aq-orders-stat"><span>Facturas</span><strong>{totals.count}</strong></article>
        <article className="aq-orders-stat"><span>Monto facturado</span><strong>{formatCurrency(totals.total)}</strong></article>
        <article className="aq-orders-stat"><span>Cobrado</span><strong>{formatCurrency(totals.paid)}</strong></article>
        <article className="aq-orders-stat"><span>Pendiente</span><strong>{formatCurrency(totals.pending)}</strong></article>
      </div>

      <div className="aq-filters" style={{ marginBottom: 10 }}>
        <input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por factura, pedido o cliente" />
        <select className="aq-input" value={selectedOrder} onChange={(e) => setSelectedOrder(e.target.value)} style={{ maxWidth: 340 }}>
          <option value="">Seleccionar pedido para facturar</option>
          {creatableOrders.map((o) => {
            const id = o.data.uuid ?? o.id
            return <option key={id} value={id}>{id} · {o.data.clientName ?? 'Cliente'} · {formatCurrency(Number(o.data.total ?? 0))}</option>
          })}
        </select>
        <button className="aq-btn aq-btn-primary" onClick={() => void createInvoiceFromOrder()} disabled={!selectedOrder || creating}>
          {creating ? 'Creando…' : 'Nueva Factura'}
        </button>
      </div>

      <div className="aq-panel">
        <div className="aq-grid-header" style={{ gridTemplateColumns: '1fr 1fr .9fr .9fr .9fr .9fr .7fr 1.3fr' }}>
          <div>Factura</div><div>Cliente</div><div>Fecha</div><div>Total</div><div>Cobrado</div><div>Pendiente</div><div>Estado</div><div>Acciones</div>
        </div>
        <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin facturas." />
        {!loading && !error && filtered.map((x) => (
          <div key={x.id} className="aq-grid-row" style={{ gridTemplateColumns: '1fr 1fr .9fr .9fr .9fr .9fr .7fr 1.3fr' }}>
            <div><div className="aq-strong">{x.id}</div><div className="aq-sub">Pedido: {x.orderId}</div></div>
            <div><div>{x.clientName}</div><div className="aq-sub">{x.clientRef}</div></div>
            <div>{formatDate(x.issuedAt)}</div>
            <div className="aq-strong">{formatCurrency(x.total)}</div>
            <div>{formatCurrency(x.paid)}</div>
            <div>{formatCurrency(x.pending)}</div>
            <div><span className={`aq-status ${statusTone(x.status)}`}>{statusLabel(x.status)}</span></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link className="aq-btn" to={`/invoices/${encodeURIComponent(x.id)}?order=${encodeURIComponent(x.orderId)}`}>Ver detalle</Link>
              <button className="aq-btn" onClick={() => printInvoice(x)}>Imprimir</button>
              <button className="aq-btn aq-btn-primary" onClick={() => void shareInvoicePdfWhatsApp(x)}>WhatsApp PDF</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}


