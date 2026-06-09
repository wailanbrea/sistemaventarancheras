import { useMemo, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { resolvePdfEndpoint } from '../lib/pdf'

type CheckResult = {
  url: string
  ok: boolean
  status?: number
  contentType?: string
  pdfMagic?: boolean
  note: string
}

async function checkUrl(url: string): Promise<CheckResult> {
  try {
    const resp = await fetch(url, { method: 'GET' })
    const contentType = resp.headers.get('content-type') ?? ''
    const blob = await resp.blob()
    const head = await blob.slice(0, 5).text()
    const pdfMagic = head.startsWith('%PDF-')
    const ok = resp.ok && (contentType.toLowerCase().includes('application/pdf') || pdfMagic)
    return {
      url,
      ok,
      status: resp.status,
      contentType,
      pdfMagic,
      note: ok ? 'PDF válido' : 'No responde como PDF',
    }
  } catch (e) {
    return {
      url,
      ok: false,
      note: e instanceof Error ? e.message : String(e),
    }
  }
}

export function PdfHealthPage() {
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<CheckResult[]>([])

  const invoicePrimary = useMemo(
    () => resolvePdfEndpoint(import.meta.env.VITE_INVOICE_PDF_ENDPOINT, 'invoice_pdf.php'),
    [],
  )
  const receivablePrimary = useMemo(
    () => resolvePdfEndpoint(import.meta.env.VITE_RECEIVABLE_PDF_ENDPOINT, 'receivable_pdf.php'),
    [],
  )

  const invoiceSample = `${invoicePrimary}?invoice=FAC-HEALTH&client=Health+Check&status=Pagada&subtotal=100&tax=18&total=118`
  const receivableSample = `${receivablePrimary}?account=CXC-HEALTH&client=Health+Check&invoice=FAC-HEALTH&status=Abierta&total=118&paid=50&pending=68&due=30+abr+2026`

  const invoiceAlt = invoiceSample.replace('/api/invoice_pdf.php', '/VentasRancheras/api/invoice_pdf.php')
  const receivableAlt = receivableSample.replace('/api/receivable_pdf.php', '/VentasRancheras/api/receivable_pdf.php')

  async function runChecks() {
    setLoading(true)
    try {
      const checks = await Promise.all([
        checkUrl(invoiceSample),
        checkUrl(invoiceAlt),
        checkUrl(receivableSample),
        checkUrl(receivableAlt),
      ])
      setResults(checks)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section>
      <PageHeader title="Diagnóstico PDF" subtitle="Verifica si los endpoints responden como application/pdf" />

      <div className="aq-panel" style={{ marginBottom: 12 }}>
        <div style={{ display: 'grid', gap: 8 }}>
          <div><strong>VITE_INVOICE_PDF_ENDPOINT:</strong> {import.meta.env.VITE_INVOICE_PDF_ENDPOINT ?? '(vacío)'}</div>
          <div><strong>VITE_RECEIVABLE_PDF_ENDPOINT:</strong> {import.meta.env.VITE_RECEIVABLE_PDF_ENDPOINT ?? '(vacío)'}</div>
          <div><strong>Invoice endpoint resuelto:</strong> {invoicePrimary}</div>
          <div><strong>CxC endpoint resuelto:</strong> {receivablePrimary}</div>
        </div>
        <div style={{ marginTop: 12 }}>
          <button className="aq-btn aq-btn-primary" onClick={() => void runChecks()} disabled={loading}>
            {loading ? 'Verificando...' : 'Verificar Endpoints PDF'}
          </button>
        </div>
      </div>

      <div className="aq-panel">
        <div className="aq-grid-header" style={{ gridTemplateColumns: '2.4fr .5fr .9fr .6fr 1fr' }}>
          <div>URL</div>
          <div>HTTP</div>
          <div>Content-Type</div>
          <div>%PDF</div>
          <div>Resultado</div>
        </div>

        {results.length === 0 && <div className="aq-state">Sin resultados aún. Ejecuta la verificación.</div>}

        {results.map((r) => (
          <div key={r.url} className="aq-grid-row" style={{ gridTemplateColumns: '2.4fr .5fr .9fr .6fr 1fr' }}>
            <div style={{ overflowWrap: 'anywhere' }}>{r.url}</div>
            <div>{r.status ?? '—'}</div>
            <div>{r.contentType ?? '—'}</div>
            <div>{r.pdfMagic == null ? '—' : r.pdfMagic ? 'sí' : 'no'}</div>
            <div>
              <span className={`aq-status ${r.ok ? 'ok' : 'bad'}`}>{r.ok ? 'OK' : 'FALLA'}</span>
              <div className="aq-sub" style={{ marginTop: 4 }}>{r.note}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

