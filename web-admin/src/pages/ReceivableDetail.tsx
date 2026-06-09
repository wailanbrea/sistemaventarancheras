import { addDoc, collection, doc, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { formatCurrency, formatDate } from '../lib/format'
import { buildProfessionalA4Html, printHtmlDocument, printPdfFromCandidates, resolvePdfEndpoint } from '../lib/pdf'
import { statusLabel } from '../lib/status'
import { stampSyncMeta } from '../lib/sync'
import type { PaymentDoc, ReceivableDoc } from '../types'

type Row = { id: string; data: PaymentDoc }
type SortMode = 'recent' | 'amount_desc'
type PaymentMethod = 'Efectivo' | 'Transferencia Bancaria' | 'Cheque' | 'Tarjeta Débito/Crédito'
const RECEIVABLE_PDF_ENDPOINT =
  resolvePdfEndpoint(import.meta.env.VITE_RECEIVABLE_PDF_ENDPOINT, 'receivable_pdf.php')

export function ReceivableDetailPage() {
  const { id = '' } = useParams()
  const [docData, setDocData] = useState<ReceivableDoc | null>(null)
  const [payments, setPayments] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sortMode, setSortMode] = useState<SortMode>('recent')
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [form, setForm] = useState<{ date: string; amount: string; method: PaymentMethod; reference: string }>({
    date: new Date().toISOString().slice(0, 10),
    amount: '',
    method: 'Efectivo',
    reference: '',
  })

  useEffect(() => {
    const unsubDoc = onSnapshot(
      doc(db, 'receivables', id),
      (snap) => {
        setDocData(snap.exists() ? (snap.data() as ReceivableDoc) : null)
        setLoading(false)
      },
      (e) => {
        setError(e.message)
        setLoading(false)
      },
    )

    const unsubPayments = onSnapshot(
      query(collection(db, 'receivables', id, 'payments'), orderBy('createdAt', 'desc')),
      (snap) => setPayments(snap.docs.map((d) => ({ id: d.id, data: d.data() as PaymentDoc }))),
    )

    return () => {
      unsubDoc()
      unsubPayments()
    }
  }, [id])

  const totals = useMemo(() => {
    const total = Number(docData?.amount ?? 0)
    const paid = Number(docData?.paidAmount ?? 0)
    const pending = Math.max(0, total - paid)
    const progress = total > 0 ? Math.min(100, (paid / total) * 100) : 0
    return { total, paid, pending, progress }
  }, [docData])

  const dueInfo = useMemo(() => {
    const due = Number(docData?.dueDate ?? 0)
    if (!due) return 'Sin vencimiento definido'
    const days = Math.ceil((due - Date.now()) / (1000 * 60 * 60 * 24))
    if (days < 0) return `Vencida hace ${Math.abs(days)} día(s)`
    if (days === 0) return 'Vence hoy'
    return `Vencimiento en ${days} día(s)`
  }, [docData?.dueDate])

  const orderedPayments = useMemo(() => {
    if (sortMode === 'amount_desc') {
      return [...payments].sort((a, b) => Number(b.data.amount ?? 0) - Number(a.data.amount ?? 0))
    }
    return payments
  }, [payments, sortMode])

  async function onSubmitPayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!docData) return
    setSubmitError(null)

    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      setSubmitError('Ingrese un monto válido mayor a 0.')
      return
    }
    if (amount > totals.pending) {
      setSubmitError('El abono no puede ser mayor al saldo pendiente.')
      return
    }

    try {
      setSaving(true)
      const createdAt = new Date(`${form.date}T12:00:00`).getTime()

      await addDoc(
        collection(db, 'receivables', id, 'payments'),
        stampSyncMeta(
          {
            uuid: form.reference.trim() || undefined,
            amount,
            method: form.method,
            note: form.reference.trim() || undefined,
            createdAt,
          },
          'web-admin',
        ),
      )

      const nextPaid = Number(docData.paidAmount ?? 0) + amount
      const total = Number(docData.amount ?? 0)
      const nextStatus: ReceivableDoc['status'] = nextPaid <= 0 ? 'open' : nextPaid >= total ? 'paid' : 'partial'

      await updateDoc(
        doc(db, 'receivables', id),
        stampSyncMeta(
          {
            paidAmount: nextPaid,
            status: nextStatus,
          },
          'web-admin',
        ),
      )

      setForm((prev) => ({ ...prev, amount: '', reference: '' }))
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'No se pudo guardar el abono.')
    } finally {
      setSaving(false)
    }
  }

  function buildReceivablePdfUrl() {
    if (!docData) return ''
    const url = new URL(RECEIVABLE_PDF_ENDPOINT, window.location.origin)
    url.searchParams.set('account', String(docData.uuid ?? id))
    url.searchParams.set('client', String(docData.clientName ?? 'Cliente'))
    url.searchParams.set('invoice', String(docData.orderUuid ?? '—'))
    url.searchParams.set('status', statusLabel(String(docData.status ?? 'open')))
    url.searchParams.set('total', String(Number(totals.total.toFixed(2))))
    url.searchParams.set('paid', String(Number(totals.paid.toFixed(2))))
    url.searchParams.set('pending', String(Number(totals.pending.toFixed(2))))
    url.searchParams.set('due', formatDate(docData.dueDate))
    const paymentPayload = orderedPayments.slice(0, 150).map((p) => ({
      date: formatDate(p.data.createdAt),
      ref: p.data.uuid ?? p.id,
      method: p.data.method ?? '—',
      amount: Number(p.data.amount ?? 0),
    }))
    url.searchParams.set('payments', JSON.stringify(paymentPayload))
    // Evita URLs gigantes que pueden causar PDF en blanco por truncamiento del query string.
    if (url.toString().length > 1800) {
      const compactPayments = orderedPayments.slice(0, 20).map((p) => ({
        date: formatDate(p.data.createdAt),
        ref: String(p.data.uuid ?? p.id).slice(0, 24),
        method: String(p.data.method ?? '—').slice(0, 24),
        amount: Number(p.data.amount ?? 0),
      }))
      url.searchParams.set('payments', JSON.stringify(compactPayments))
    }
    if (url.toString().length > 1800) {
      url.searchParams.delete('payments')
    }
    return url.toString()
  }

  function printState() {
    const pdfUrl = buildReceivablePdfUrl()
    if (!pdfUrl) return
    const altUrl = pdfUrl.replace('/api/receivable_pdf.php', '/VentasRancheras/api/receivable_pdf.php')
    void printPdfFromCandidates([pdfUrl, altUrl]).catch((e) => {
      console.error('No se pudo imprimir PDF de CxC:', e)
      if (!docData) return
      const rows = orderedPayments.length
        ? orderedPayments.map((p, idx) => ({
            idx: idx + 1,
            desc: `${formatDate(p.data.createdAt)} · Ref ${String(p.data.uuid ?? p.id)}`,
            qty: '1',
            unit: String(p.data.method ?? '—'),
            subtotal: formatCurrency(Number(p.data.amount ?? 0)),
          }))
        : [{ idx: 1, desc: 'Sin pagos registrados', qty: '—', unit: '—', subtotal: formatCurrency(0) }]
      const html = buildProfessionalA4Html({
        title: `Estado CxC ${String(docData.uuid ?? id)}`,
        docLabel: 'ESTADO CxC',
        docNumber: String(docData.uuid ?? id),
        dateText: formatDate(Date.now()),
        status: statusLabel(String(docData.status ?? 'open')),
        clientName: String(docData.clientName ?? 'Cliente'),
        seller: 'Cobros',
        rows,
        subtotalText: `RD$ ${totals.total.toFixed(2)}`,
        taxText: 'RD$ 0.00',
        totalText: `RD$ ${totals.pending.toFixed(2)}`,
        paidText: `RD$ ${totals.paid.toFixed(2)}`,
        pendingText: `RD$ ${totals.pending.toFixed(2)}`,
        note: 'Estado de cuenta por cobrar con historial de pagos aplicado.',
      })
      printHtmlDocument(html)
    })
  }

  function sendByEmail() {
    if (!docData) return
    const pdfUrl = buildReceivablePdfUrl()
    const subject = encodeURIComponent(`Estado de cuenta ${docData.uuid ?? id}`)
    const body = encodeURIComponent(
      `Cliente: ${docData.clientName ?? 'N/A'}\n` +
        `Cuenta: ${docData.uuid ?? id}\n` +
        `Monto total: ${formatCurrency(totals.total)}\n` +
        `Pagado: ${formatCurrency(totals.paid)}\n` +
        `Pendiente: ${formatCurrency(totals.pending)}\n` +
        `Vencimiento: ${formatDate(docData.dueDate)}\n` +
        `PDF: ${pdfUrl}\n`,
    )
    window.location.href = `mailto:?subject=${subject}&body=${body}`
  }

  return (
    <section>
      <PageHeader
        title={`Detalle de Cuenta #${docData?.uuid ?? id}`}
        subtitle={`Cliente: ${docData?.clientName ?? '—'} | Factura: ${docData?.orderUuid ?? '—'}`}
        backTo="/receivables"
      />

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 14 }}>
        <button className="aq-btn" onClick={printState}>
          <span className="material-symbols-outlined">print</span>
          Imprimir Estado
        </button>
        <button className="aq-btn aq-btn-primary" onClick={sendByEmail}>
          <span className="material-symbols-outlined">share</span>
          Enviar por Correo
        </button>
      </div>

      <ListState loading={loading} error={error} empty={!loading && !error && !docData} emptyText="Registro no encontrado." />

      {docData && (
        <>
          <div className="aq-cxc-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(260px, 1fr))', gap: 12, marginBottom: 14 }}>
            <div className="aq-detail-card" style={{ padding: 18 }}>
              <div style={{ color: '#64748b', fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em' }}>Monto Total</div>
              <div style={{ marginTop: 8, fontSize: 48, fontWeight: 800, letterSpacing: '-.02em' }}>{formatCurrency(totals.total)}</div>
              <div style={{ color: '#64748b', fontSize: 13, marginTop: 6 }}>Incluye impuestos aplicados</div>
            </div>

            <div className="aq-detail-card" style={{ padding: 18 }}>
              <div style={{ color: '#64748b', fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em' }}>Total Pagado</div>
              <div style={{ marginTop: 8, fontSize: 48, fontWeight: 800, letterSpacing: '-.02em', color: '#0e7490' }}>{formatCurrency(totals.paid)}</div>
              <div style={{ marginTop: 10, height: 8, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden' }}>
                <div style={{ width: `${totals.progress}%`, height: '100%', background: '#0e7490' }} />
              </div>
            </div>

            <div className="aq-detail-card" style={{ padding: 18 }}>
              <div style={{ color: '#64748b', fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em' }}>Saldo Pendiente</div>
              <div style={{ marginTop: 8, fontSize: 48, fontWeight: 800, letterSpacing: '-.02em', color: '#b91c1c' }}>{formatCurrency(totals.pending)}</div>
              <div style={{ color: '#b91c1c', fontSize: 13, marginTop: 6 }}>{dueInfo}</div>
            </div>
          </div>

          <div className="aq-cxc-layout" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div>
              <div className="aq-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid #edf2f9' }}>
                  <h3 style={{ margin: 0, fontSize: 30 }}>Historial de Pagos</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 13, color: '#64748b' }}>Filtrar por:</span>
                    <select className="aq-input" style={{ maxWidth: 170 }} value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)}>
                      <option value="recent">Más Recientes</option>
                      <option value="amount_desc">Monto Mayor</option>
                    </select>
                  </div>
                </div>

                <div className="aq-grid-header" style={{ gridTemplateColumns: '.7fr .9fr 1fr .8fr .8fr' }}>
                  <div>Fecha</div>
                  <div>Referencia</div>
                  <div>Método</div>
                  <div>Monto</div>
                  <div>Estado</div>
                </div>

                <ListState loading={false} error={null} empty={orderedPayments.length === 0} emptyText="Sin pagos registrados." />

                {orderedPayments.map((pay) => (
                  <div key={pay.id} className="aq-grid-row" style={{ gridTemplateColumns: '.7fr .9fr 1fr .8fr .8fr' }}>
                    <div>{formatDate(pay.data.createdAt)}</div>
                    <div className="aq-strong">{pay.data.uuid ?? pay.id}</div>
                    <div>{pay.data.method ?? '—'}</div>
                    <div className="aq-strong">{formatCurrency(pay.data.amount)}</div>
                    <div>
                      <span className="aq-status ok">Confirmado</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="aq-detail-card" style={{ marginTop: 12, padding: 28, textAlign: 'center', borderStyle: 'dashed' }}>
                <div style={{ width: 68, height: 68, borderRadius: 999, background: '#f1f5f9', margin: '0 auto 10px', display: 'grid', placeItems: 'center' }}>
                  <span className="material-symbols-outlined" style={{ color: '#1d4ed8' }}>receipt_long</span>
                </div>
                <h4 style={{ margin: '0 0 4px', fontSize: 36 }}>Generar Reporte Detallado</h4>
                <p style={{ margin: 0, color: '#64748b' }}>Obtén un PDF con la conciliación bancaria y firmas autorizadas.</p>
                <button className="aq-btn" style={{ marginTop: 14 }} onClick={printState}>Descargar Documento</button>
              </div>
            </div>

            <aside className="aq-detail-card aq-cxc-side" style={{ padding: 16, height: 'fit-content', position: 'sticky', top: 78 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 38 }}>Registrar Abono</h3>
              <p style={{ margin: '0 0 14px', color: '#64748b' }}>Ingrese los datos del nuevo pago</p>

              <form onSubmit={onSubmitPayment}>
                <label style={{ display: 'block', fontSize: 13, marginBottom: 6 }}>Fecha del Pago</label>
                <input className="aq-input" type="date" value={form.date} onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))} />

                <label style={{ display: 'block', fontSize: 13, marginTop: 12, marginBottom: 6 }}>Monto a Abonar ($)</label>
                <input className="aq-input" type="number" step="0.01" min="0" value={form.amount} onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))} placeholder="0.00" />
                <div style={{ marginTop: 4, fontSize: 12, color: '#64748b' }}>Saldo disponible: {formatCurrency(totals.pending)}</div>

                <label style={{ display: 'block', fontSize: 13, marginTop: 12, marginBottom: 6 }}>Método de Pago</label>
                <select className="aq-input" value={form.method} onChange={(e) => setForm((p) => ({ ...p, method: e.target.value as PaymentMethod }))}>
                  <option>Efectivo</option>
                  <option>Transferencia Bancaria</option>
                  <option>Cheque</option>
                  <option>Tarjeta Débito/Crédito</option>
                </select>

                <label style={{ display: 'block', fontSize: 13, marginTop: 12, marginBottom: 6 }}>Número de Referencia</label>
                <input className="aq-input" type="text" value={form.reference} onChange={(e) => setForm((p) => ({ ...p, reference: e.target.value }))} placeholder="Ej: TR-00123" />

                {submitError && <div className="aq-state error" style={{ marginTop: 12 }}>{submitError}</div>}

                <button className="aq-btn aq-btn-primary" type="submit" disabled={saving} style={{ width: '100%', justifyContent: 'center', marginTop: 14, height: 48 }}>
                  {saving ? 'Guardando...' : 'Guardar Abono'}
                </button>

                <p style={{ margin: '10px 0 0', fontSize: 12, color: '#64748b', textAlign: 'center' }}>
                  Al guardar, se enviará una notificación automática al cliente y se actualizará el inventario vinculado.
                </p>
              </form>
            </aside>
          </div>

          <style>{`
            @media (max-width: 1100px) {
              .aq-cxc-summary { grid-template-columns: 1fr !important; }
              .aq-cxc-layout { grid-template-columns: 1fr !important; }
              .aq-cxc-side { position: static !important; }
            }
          `}</style>
        </>
      )}
    </section>
  )
}

