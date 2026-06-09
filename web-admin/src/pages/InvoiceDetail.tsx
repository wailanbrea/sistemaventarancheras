import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { formatCurrency, formatDate } from '../lib/format'
import { buildProfessionalA4Html, printHtmlDocument, printPdfFromCandidates, resolvePdfEndpoint } from '../lib/pdf'
import { statusLabel, statusTone } from '../lib/status'
import type { OrderDoc } from '../types'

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

type Receivable = { paidAmount?: number }

type InvoiceTemplateSettings = {
  companyName?: string
  rnc?: string
  phone?: string
  address?: string
  email?: string
  primaryColor?: string
  legalNote?: string
  footer?: string
}

const INVOICE_PDF_ENDPOINT =
  resolvePdfEndpoint(import.meta.env.VITE_INVOICE_PDF_ENDPOINT, 'invoice_pdf.php')

export function InvoiceDetailPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [invoice, setInvoice] = useState<InvoiceDoc | null>(null)
  const [paid, setPaid] = useState(0)
  const [template, setTemplate] = useState<InvoiceTemplateSettings>({
    companyName: 'Ventas Rancheras',
    primaryColor: '#004583',
    legalNote: 'Gracias por su compra.',
    footer: 'Documento generado electrónicamente.',
  })

  useEffect(() => {
    let mounted = true
    async function run() {
      setLoading(true)
      setError(null)
      try {
        let inv: InvoiceDoc | null = null
        let resolvedDocId = id

        const byDocId = await getDoc(doc(db, 'invoices', id))
        if (byDocId.exists()) {
          inv = byDocId.data() as InvoiceDoc
          resolvedDocId = byDocId.id
        } else {
          const byUuid = await getDocs(query(collection(db, 'invoices'), where('uuid', '==', id)))
          if (!byUuid.empty) {
            const first = byUuid.docs[0]
            inv = first.data() as InvoiceDoc
            resolvedDocId = first.id
          }
        }

        if (!inv) {
          const orderFallback = params.get('order') ?? id
          const orderByDocId = await getDoc(doc(db, 'orders', orderFallback))
          if (orderByDocId.exists()) {
            const order = orderByDocId.data() as OrderDoc
            const total = Number(order.total ?? 0)
            inv = {
              uuid: `FAC-${String(order.uuid ?? orderByDocId.id).slice(0, 8).toUpperCase()}`,
              orderUuid: String(order.uuid ?? orderByDocId.id),
              clientId: order.clientId ?? '',
              clientName: order.clientName ?? 'Cliente',
              subtotal: total,
              tax: 0,
              total,
              status: 'issued',
              issuedAt: order.createdAt ?? Date.now(),
              updatedAt: order.updatedAt ?? order.createdAt ?? Date.now(),
            }
            resolvedDocId = String(order.uuid ?? orderByDocId.id)
          } else {
            const orderByUuid = await getDocs(query(collection(db, 'orders'), where('uuid', '==', orderFallback)))
            if (!orderByUuid.empty) {
              const orderDoc = orderByUuid.docs[0]
              const order = orderDoc.data() as OrderDoc
              const total = Number(order.total ?? 0)
              inv = {
                uuid: `FAC-${String(order.uuid ?? orderDoc.id).slice(0, 8).toUpperCase()}`,
                orderUuid: String(order.uuid ?? orderDoc.id),
                clientId: order.clientId ?? '',
                clientName: order.clientName ?? 'Cliente',
                subtotal: total,
                tax: 0,
                total,
                status: 'issued',
                issuedAt: order.createdAt ?? Date.now(),
                updatedAt: order.updatedAt ?? order.createdAt ?? Date.now(),
              }
              resolvedDocId = String(order.uuid ?? orderDoc.id)
            }
          }
        }

        if (!inv) throw new Error('Factura no encontrada')
        if (!mounted) return
        setInvoice({ ...inv, uuid: inv.uuid ?? resolvedDocId })

        const orderUuid = inv.orderUuid ?? ''
        if (orderUuid) {
          const paySnap = await getDocs(query(collection(db, 'receivables'), where('orderUuid', '==', orderUuid)))
          const amount = paySnap.docs.reduce((a, d) => a + Number((d.data() as Receivable).paidAmount ?? 0), 0)
          if (mounted) setPaid(amount)
        }
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : 'Error cargando factura')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void run()
    return () => {
      mounted = false
    }
  }, [id, params])

  useEffect(() => {
    let mounted = true
    async function loadTemplate() {
      const snap = await getDoc(doc(db, 'settings', 'invoice_template'))
      if (snap.exists() && mounted) {
        setTemplate((s) => ({ ...s, ...(snap.data() as InvoiceTemplateSettings) }))
      }
    }
    void loadTemplate()
    return () => {
      mounted = false
    }
  }, [])

  const model = useMemo(() => {
    if (!invoice) return null
    const total = Number(invoice.total ?? 0)
    const subtotal = Number(invoice.subtotal ?? total)
    const tax = Number(invoice.tax ?? Math.max(0, total - subtotal))
    const pending = Math.max(0, total - paid)
    return {
      id: invoice.uuid ?? id,
      orderId: invoice.orderUuid ?? '—',
      clientName: invoice.clientName ?? 'Cliente',
      clientRef: invoice.clientId ? `ID Cliente: ${invoice.clientId}` : `Pedido: ${invoice.orderUuid ?? '—'}`,
      date: invoice.issuedAt ?? invoice.updatedAt ?? Date.now(),
      status: statusLabel(String(invoice.status ?? 'issued')),
      subtotal,
      tax,
      total,
      paid,
      pending,
    }
  }, [invoice, id, paid])

  function buildPdfUrl() {
    if (!model) return ''
    const url = new URL(INVOICE_PDF_ENDPOINT, window.location.origin)
    url.searchParams.set('invoice', model.id)
    url.searchParams.set('client', model.clientName)
    url.searchParams.set('status', model.status)
    url.searchParams.set('subtotal', String(Number(model.subtotal.toFixed(2))))
    url.searchParams.set('tax', String(Number(model.tax.toFixed(2))))
    url.searchParams.set('total', String(Number(model.total.toFixed(2))))
    return url.toString()
  }

  function onPrint() {
    const pdfUrl = buildPdfUrl()
    if (!pdfUrl) return
    const altUrl = pdfUrl.replace('/api/invoice_pdf.php', '/VentasRancheras/api/invoice_pdf.php')
    void printPdfFromCandidates([pdfUrl, altUrl]).catch((e) => {
      console.error('No se pudo imprimir PDF de factura:', e)
      if (!model) return
      const html = buildProfessionalA4Html({
        title: `Factura ${model.id}`,
        docLabel: 'FACTURA',
        docNumber: model.id,
        dateText: formatDate(model.date),
        status: model.status,
        clientName: model.clientName,
        clientRnc: template.rnc,
        clientPhone: template.phone,
        clientEmail: template.email,
        clientAddress: template.address,
        seller: 'Web Admin',
        rows: [
          { idx: 1, desc: 'Productos facturados', qty: '1', unit: formatCurrency(model.subtotal), subtotal: formatCurrency(model.subtotal) },
        ],
        subtotalText: `RD$ ${model.subtotal.toFixed(2)}`,
        taxText: `RD$ ${model.tax.toFixed(2)}`,
        totalText: `RD$ ${model.total.toFixed(2)}`,
        paidText: `RD$ ${model.paid.toFixed(2)}`,
        pendingText: `RD$ ${model.pending.toFixed(2)}`,
        note: `${template.legalNote ?? ''} ${template.footer ?? ''}`.trim(),
        primaryColor: template.primaryColor,
      })
      printHtmlDocument(html)
    })
  }

  async function onShareWhatsAppPdf() {
    if (!model) return
    const pdfUrl = buildPdfUrl()
    const text = `Factura ${model.id} · ${model.clientName} · Total ${formatCurrency(model.total)}`
    const shareText = `${text}\nPDF: ${pdfUrl}`
    const navApi = navigator as Navigator & { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> }
    if (navApi.share) {
      await navApi.share({ title: `Factura ${model.id}`, text: shareText, url: pdfUrl })
      return
    }
    window.open(pdfUrl, '_blank')
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank')
  }

  return (
    <section>
      <PageHeader title={`Factura ${model?.id ?? ''}`} subtitle="Detalle de factura" />

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button className="aq-btn" onClick={() => nav('/invoices')}>Volver</button>
        <button className="aq-btn" onClick={onPrint} disabled={!model}>Imprimir</button>
        <button className="aq-btn aq-btn-primary" onClick={() => void onShareWhatsAppPdf()} disabled={!model}>WhatsApp PDF</button>
      </div>

      {loading && <div className="aq-panel">Cargando factura...</div>}
      {error && <div className="aq-panel">{error}</div>}

      {!loading && !error && model && (
        <div
          className="aq-panel"
          style={{
            display: 'grid',
            gap: 16,
            background: 'linear-gradient(180deg, #ffffff 0%, #f7f9ff 100%)',
            border: '1px solid #cfd7eb',
            borderRadius: 16,
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '2fr 1fr',
              gap: 14,
              padding: 14,
              border: '1px solid #dbe4fb',
              borderRadius: 12,
              background: '#f1f5ff',
            }}
          >
            <div>
              <div style={{ color: '#5b6472', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 }}>Factura</div>
              <div style={{ fontSize: 28, fontWeight: 900, color: template.primaryColor ?? '#0b2f67', lineHeight: 1.1 }}>{model.id}</div>
              <div style={{ marginTop: 4, color: '#5b6472' }}>{formatDate(model.date)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: '#5b6472', fontSize: 12 }}>Estado</div>
              <span className={`aq-status ${statusTone(model.status)}`}>{model.status}</span>
              <div style={{ marginTop: 10, color: '#5b6472', fontSize: 12 }}>Pedido</div>
              <div style={{ fontWeight: 700 }}>{model.orderId}</div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 12,
              padding: 14,
              border: '1px solid #e4e8f5',
              borderRadius: 12,
              background: '#fff',
            }}
          >
            <div>
              <div style={{ color: '#5b6472', fontSize: 12 }}>{template.companyName ?? 'Empresa'}</div>
              <div style={{ fontWeight: 800, fontSize: 18 }}>{model.clientName}</div>
              <div style={{ color: '#697180', marginTop: 2 }}>{model.clientRef}</div>
              <div style={{ color: '#697180', marginTop: 6, fontSize: 12 }}>
                {[template.rnc, template.phone, template.email].filter(Boolean).join(' · ')}
              </div>
              {template.address ? <div style={{ color: '#697180', marginTop: 2, fontSize: 12 }}>{template.address}</div> : null}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: '#5b6472', fontSize: 12 }}>Total Factura</div>
              <div style={{ color: template.primaryColor ?? '#0b3f88', fontWeight: 900, fontSize: 30, lineHeight: 1 }}>{formatCurrency(model.total)}</div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: 10,
              padding: 14,
              border: '1px solid #e4e8f5',
              borderRadius: 12,
              background: '#fff',
            }}
          >
            <div><div className="aq-sub">Subtotal</div><div className="aq-strong">{formatCurrency(model.subtotal)}</div></div>
            <div><div className="aq-sub">IVA</div><div className="aq-strong">{formatCurrency(model.tax)}</div></div>
            <div><div className="aq-sub">Cobrado</div><div className="aq-strong" style={{ color: '#047857' }}>{formatCurrency(model.paid)}</div></div>
            <div><div className="aq-sub">Pendiente</div><div className="aq-strong" style={{ color: '#ba1a1a' }}>{formatCurrency(model.pending)}</div></div>
            <div><div className="aq-sub">Fecha</div><div className="aq-strong">{formatDate(model.date)}</div></div>
            <div><div className="aq-sub">ID Cliente</div><div className="aq-strong">{model.clientRef.replace('ID Cliente: ', '')}</div></div>
          </div>

          <div style={{ color: '#6b7280', fontSize: 12 }}>
            {template.legalNote}
            {template.footer ? ` · ${template.footer}` : ''}
          </div>
        </div>
      )}
    </section>
  )
}
