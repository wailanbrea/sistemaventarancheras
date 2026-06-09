export function resolvePdfEndpoint(envEndpoint: string | undefined, fileName: string): string {
  if (envEndpoint && envEndpoint.trim()) return envEndpoint.trim()
  const origin = window.location.origin
  const host = window.location.hostname.toLowerCase()
  const isLocal = host === 'localhost' || host === '127.0.0.1'
  if (isLocal) return `${origin}/VentasRancheras/api/${fileName}`
  return `${origin}/api/${fileName}`
}

export async function fetchFirstWorkingPdfBlob(urls: string[]): Promise<{ blob: Blob; url: string }> {
  let lastError = 'No se pudo obtener PDF'
  for (const url of urls) {
    try {
      const resp = await fetch(url, { method: 'GET' })
      if (!resp.ok) {
        lastError = `HTTP ${resp.status} en ${url}`
        continue
      }
      const ct = resp.headers.get('content-type')?.toLowerCase() ?? ''
      const blob = await resp.blob()
      const isPdfByType = ct.includes('application/pdf')
      const head = await blob.slice(0, 5).text()
      const isPdfByMagic = head.startsWith('%PDF-')
      if (!isPdfByType && !isPdfByMagic) {
        lastError = `Respuesta no PDF en ${url}`
        continue
      }
      return { blob, url }
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    }
  }
  throw new Error(lastError)
}

export async function printPdfFromCandidates(urls: string[]) {
  const { blob } = await fetchFirstWorkingPdfBlob(urls)
  const blobUrl = URL.createObjectURL(blob)
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.src = blobUrl
  document.body.appendChild(iframe)
  iframe.onload = () => {
    iframe.contentWindow?.focus()
    iframe.contentWindow?.print()
    setTimeout(() => {
      URL.revokeObjectURL(blobUrl)
      iframe.remove()
    }, 1600)
  }
}

export function printHtmlDocument(html: string) {
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc) {
    iframe.remove()
    throw new Error('No se pudo crear documento de impresión')
  }
  doc.open()
  doc.write(html)
  doc.close()
  iframe.onload = () => {
    iframe.contentWindow?.focus()
    iframe.contentWindow?.print()
    setTimeout(() => iframe.remove(), 1600)
  }
  if (doc.readyState === 'complete') {
    iframe.contentWindow?.focus()
    iframe.contentWindow?.print()
    setTimeout(() => iframe.remove(), 1600)
  }
}

export function buildProfessionalA4Html(params: {
  title: string
  docLabel: string
  docNumber: string
  dateText: string
  status: string
  clientName: string
  clientRnc?: string
  clientPhone?: string
  clientEmail?: string
  clientAddress?: string
  seller?: string
  rows: Array<{ idx: number | string; desc: string; qty?: string; unit?: string; subtotal: string }>
  subtotalText: string
  taxText: string
  totalText: string
  paidText?: string
  pendingText?: string
  note?: string
  primaryColor?: string
}) {
  const c = params.primaryColor || '#005dac'
  const rows = params.rows
    .map(
      (r) => `<tr>
        <td class="center">${r.idx}</td>
        <td>${r.desc}</td>
        <td class="center">${r.qty ?? '—'}</td>
        <td class="right">${r.unit ?? '—'}</td>
        <td class="right">${r.subtotal}</td>
      </tr>`,
    )
    .join('')

  const paidPending = params.paidText || params.pendingText
    ? `<div class="line"><span>Cobrado:</span><strong>${params.paidText ?? '—'}</strong></div>
       <div class="line"><span>Pendiente:</span><strong>${params.pendingText ?? '—'}</strong></div>`
    : ''

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><title>${params.title}</title>
  <style>
  @page { size: A4 portrait; margin: 8mm; }
  *{box-sizing:border-box}
  :root{
    --a4-content-width: 194mm; /* 210 - 8 - 8 */
    --font-xs: 8.5pt;
    --font-sm: 9.5pt;
    --font-md: 10.5pt;
    --font-lg: 12pt;
    --font-xl: 22pt;
  }
  body{font-family:Arial,Helvetica,sans-serif;color:#1f2937;margin:0;background:#fff;font-size:var(--font-sm)}
  .sheet{width:var(--a4-content-width);max-width:var(--a4-content-width);border:1px solid #d8deea;padding:3mm;margin:0 auto}
  .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid ${c};padding-bottom:8px}
  .brand{display:flex;gap:12px;align-items:center}
  .icon{width:13mm;height:13mm;border-radius:2.4mm;background:${c};color:#fff;display:grid;place-items:center;font-size:16pt}
  .name{font-size:var(--font-xl);line-height:1;font-weight:900;color:${c}}
  .sub{font-size:var(--font-sm);color:#64748b;letter-spacing:.08em}
  .meta{font-size:var(--font-sm);line-height:1.42}
  .sec{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
  .fact h2{margin:0 0 6px;color:${c};font-size:var(--font-xl)}
  .pair{display:flex;gap:8px;margin:2px 0;font-size:var(--font-md)}
  .pair b{min-width:24mm}
  .status{display:inline-block;background:#ffe8a3;color:#664d00;border-radius:2mm;padding:1mm 2.5mm;font-weight:700;font-size:var(--font-sm)}
  .client{background:#f4f8ff;border:1px solid #c8d8f0;border-radius:2mm;padding:2.4mm}
  .client h3{margin:0 0 5px;color:${c};font-size:var(--font-lg)}
  .client p{margin:2px 0;font-size:var(--font-md)}
  table{width:100%;border-collapse:collapse;margin-top:10px;page-break-inside:auto}
  th,td{border:1px solid #d0d5dd;padding:1.6mm 1.8mm;font-size:var(--font-md)}
  thead th{background:${c};color:#fff}
  .center{text-align:center}.right{text-align:right}
  .bottom{display:grid;grid-template-columns:1fr 74mm;gap:8px;margin-top:8px}
  .obs{background:#f4f8ff;border:1px solid #c8d8f0;border-radius:2mm;padding:2.4mm}
  .obs h4{margin:0 0 4px;color:${c};font-size:var(--font-sm)}
  .obs p{margin:0;font-size:var(--font-sm);line-height:1.35}
  .tot{border:1px solid #c8d8f0;border-radius:8px;overflow:hidden}
  .line{display:flex;justify-content:space-between;padding:2mm 2.4mm;font-size:var(--font-md)}
  .grand{background:${c};color:#fff;font-weight:800;font-size:var(--font-lg)}
  .qr{display:flex;gap:8px;align-items:center;margin-top:8px}
  .qrbox{width:21mm;height:21mm;border:0.5mm solid #111;
  background:
   linear-gradient(90deg,#000 50%,transparent 0) 0 0/2.4mm 2.4mm,
   linear-gradient(#000 50%,transparent 0) 0 0/2.4mm 2.4mm;
  }
  .footer{margin-top:8px;border-top:2px solid ${c};padding-top:6px;display:flex;justify-content:space-between;align-items:end}
  .fleft{font-size:var(--font-xs);color:#475467}
  .sign{width:52mm;border-top:1px solid #9ca3af;text-align:center;font-size:var(--font-xs);color:#374151;padding-top:3px}
  tr{page-break-inside:avoid;page-break-after:auto}
  thead{display:table-header-group}
  tfoot{display:table-row-group}
  .tight{margin:0}
  @media print {
    body{print-color-adjust:exact;-webkit-print-color-adjust:exact}
    .sheet{border:none;padding:0}
  }
  </style></head><body><div class="sheet">
    <div class="top">
      <div class="brand"><div class="icon">🛒</div><div><div class="name">Ventas Pro</div><div class="sub">SOLUCIONES POS DE CONFIANZA</div></div></div>
      <div class="meta">Av. Independencia 1234, Suite 401<br/>Santo Domingo, República Dominicana<br/>809-123-4567<br/>info@ventaspro.com<br/><b>RNC: 1-30-12345-6</b></div>
    </div>
    <div class="sec">
      <div class="fact">
        <h2>${params.docLabel}</h2>
        <div class="pair"><b>${params.docLabel} #:</b><span>${params.docNumber}</span></div>
        <div class="pair"><b>Fecha:</b><span>${params.dateText}</span></div>
        <div class="pair"><b>Vendedor:</b><span>${params.seller ?? 'Web Admin'}</span></div>
        <div class="pair"><b>Estado:</b><span class="status">${params.status}</span></div>
      </div>
      <div class="client">
        <h3>CLIENTE</h3>
        <p><b>${params.clientName}</b></p>
        <p><b>RNC:</b> ${params.clientRnc ?? '123456789'}</p>
        <p><b>Teléfono:</b> ${params.clientPhone ?? '809-000-0000'}</p>
        <p><b>Email:</b> ${params.clientEmail ?? 'cliente@email.com'}</p>
        <p><b>Dirección:</b> ${params.clientAddress ?? 'Santo Domingo, Rep. Dom.'}</p>
      </div>
    </div>
    <table>
      <thead><tr><th class="center">#</th><th>DESCRIPCIÓN</th><th class="center">CANTIDAD</th><th class="right">PRECIO UNIT.</th><th class="right">SUBTOTAL</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="bottom">
      <div>
        <div class="obs"><h4>OBSERVACIONES</h4><p>${params.note ?? 'Gracias por su preferencia. Para cualquier consulta, estamos a la orden.'}</p></div>
        <div class="qr"><div class="qrbox"></div><div style="font-size:11px;color:#4b5563">Escanea para verificar<br/>este documento</div></div>
      </div>
      <div class="tot">
        <div class="line"><span>Subtotal:</span><strong>${params.subtotalText}</strong></div>
        <div class="line"><span>ITBIS (18%):</span><strong>${params.taxText}</strong></div>
        ${paidPending}
        <div class="line grand"><span>TOTAL:</span><strong>${params.totalText}</strong></div>
      </div>
    </div>
    <div class="footer">
      <div class="fleft">Documento generado electrónicamente<br/>Este documento no requiere firma.</div>
      <div class="sign">Firma Autorizada</div>
    </div>
  </div></body></html>`
}
