import { doc, setDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useRealtimeDoc } from '../hooks/useRealtimeDoc'
import { recordSyncChange, stampSyncMeta } from '../lib/sync'

type SystemSettings = {
  lowStockThreshold: number
  enforceStrongPasswords: boolean
  maintenanceMode: boolean
  routeDeviationThresholdMeters: number
  simulationTickMs: number
  updatedAt?: number
  updatedBy?: string
}

type ApiCredential = {
  id: string
  name: string
  provider: 'google_maps' | 'mapbox' | 'osrm' | string
  key: string
  enabled: boolean
  notes?: string
  updatedAt?: number
  updatedBy?: string
}

type ApiSettings = {
  credentials: ApiCredential[]
  updatedAt?: number
  updatedBy?: string
}

type InvoiceTemplateSettings = {
  companyName: string
  rnc: string
  phone: string
  address: string
  email: string
  primaryColor: string
  legalNote: string
  footer: string
}

type PrinterSettings = {
  enabled: boolean
  connectionType: 'bluetooth' | 'network'
  printerName: string
  bluetoothMac: string
  networkIp: string
  networkPort: number
  paperWidth: '55mm' | '80mm'
  charset: 'utf-8' | 'cp437' | 'cp850'
  autoCut: boolean
  printLogo: boolean
  footerMessage: string
  lockInvoicePresetA4: boolean
}

const DEFAULTS: SystemSettings = {
  lowStockThreshold: 10,
  enforceStrongPasswords: true,
  maintenanceMode: false,
  routeDeviationThresholdMeters: 45,
  simulationTickMs: 1800,
}

const DEFAULT_API_SETTINGS: ApiSettings = {
  credentials: [],
}

const DEFAULT_INVOICE_TEMPLATE: InvoiceTemplateSettings = {
  companyName: 'Ventas Rancheras',
  rnc: '',
  phone: '',
  address: '',
  email: '',
  primaryColor: '#004583',
  legalNote: 'Gracias por su compra.',
  footer: 'Documento generado electrónicamente.',
}

const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  enabled: false,
  connectionType: 'bluetooth',
  printerName: 'Ticket 55mm',
  bluetoothMac: '',
  networkIp: '',
  networkPort: 9100,
  paperWidth: '55mm',
  charset: 'utf-8',
  autoCut: true,
  printLogo: false,
  footerMessage: 'Gracias por su compra!',
  lockInvoicePresetA4: false,
}

export function SettingsPage() {
  const { email, isAdmin } = useAuth()
  const [settings, setSettings] = useState<SystemSettings>(DEFAULTS)
  const [apiSettings, setApiSettings] = useState<ApiSettings>(DEFAULT_API_SETTINGS)
  const [saving, setSaving] = useState(false)
  const [savingApis, setSavingApis] = useState(false)
  const [template, setTemplate] = useState<InvoiceTemplateSettings>(DEFAULT_INVOICE_TEMPLATE)
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [printer, setPrinter] = useState<PrinterSettings>(DEFAULT_PRINTER_SETTINGS)
  const [savingPrinter, setSavingPrinter] = useState(false)
    const systemDoc = useRealtimeDoc<SystemSettings>(['settings', 'system'], DEFAULTS)
  const templateDoc = useRealtimeDoc<InvoiceTemplateSettings>(['settings', 'invoice_template'], DEFAULT_INVOICE_TEMPLATE)
  const apisDoc = useRealtimeDoc<ApiSettings>(['settings', 'apis'], DEFAULT_API_SETTINGS)
  const printerDoc = useRealtimeDoc<PrinterSettings>(['settings', 'printer'], DEFAULT_PRINTER_SETTINGS)

  useEffect(() => {
    if (!systemDoc.exists) return
    setSettings(systemDoc.data)
  }, [systemDoc.exists, systemDoc.data])

  useEffect(() => {
    if (!templateDoc.exists) return
    setTemplate(templateDoc.data)
  }, [templateDoc.exists, templateDoc.data])

  useEffect(() => {
    if (!apisDoc.exists) return
    const data = apisDoc.data
    setApiSettings({
      ...DEFAULT_API_SETTINGS,
      ...data,
      credentials: Array.isArray(data.credentials) ? data.credentials : [],
    })
  }, [apisDoc.exists, apisDoc.data])

  useEffect(() => {
    if (!printerDoc.exists) return
    setPrinter(printerDoc.data)
  }, [printerDoc.exists, printerDoc.data])
  async function saveSettings() {
    setSaving(true)
    try {
      await setDoc(
        doc(db, 'settings', 'system'),
        stampSyncMeta({
          ...settings,
          lowStockThreshold: Number(settings.lowStockThreshold) || 0,
          updatedBy: email ?? 'admin',
        }, email ?? 'admin'),
        { merge: true },
      )
      await recordSyncChange({ entity: 'settings', entityId: 'system', operation: 'update', actor: email ?? 'admin', payload: settings as unknown as Record<string, unknown> })
    } finally {
      setSaving(false)
    }
  }

  function updateCredential(idx: number, patch: Partial<ApiCredential>) {
    setApiSettings((prev) => ({
      ...prev,
      credentials: prev.credentials.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }))
  }

  function addCredential() {
    const ts = Date.now()
    setApiSettings((prev) => ({
      ...prev,
      credentials: [
        ...prev.credentials,
        {
          id: `api_${ts}`,
          name: 'Nueva API',
          provider: 'google_maps',
          key: '',
          enabled: true,
          notes: '',
        },
      ],
    }))
  }

  function removeCredential(idx: number) {
    setApiSettings((prev) => ({
      ...prev,
      credentials: prev.credentials.filter((_, i) => i !== idx),
    }))
  }

  async function saveApiSettings() {
    setSavingApis(true)
    try {
      const cleanCredentials = apiSettings.credentials.map((c) => ({
        ...c,
        name: c.name.trim(),
        provider: c.provider.trim(),
        key: c.key.trim(),
        notes: (c.notes ?? '').trim(),
        updatedAt: Date.now(),
        updatedBy: email ?? 'admin',
      }))
      await setDoc(
        doc(db, 'settings', 'apis'),
        stampSyncMeta({
          credentials: cleanCredentials,
          updatedBy: email ?? 'admin',
        }, email ?? 'admin'),
        { merge: true },
      )
      await recordSyncChange({ entity: 'settings', entityId: 'apis', operation: 'update', actor: email ?? 'admin', payload: { credentials: cleanCredentials } })
    } finally {
      setSavingApis(false)
    }
  }

  async function saveInvoiceTemplate() {
    if (printer.lockInvoicePresetA4) return
    setSavingTemplate(true)
    try {
      const clean = {
        ...template,
        companyName: template.companyName.trim(),
        rnc: template.rnc.trim(),
        phone: template.phone.trim(),
        address: template.address.trim(),
        email: template.email.trim(),
        primaryColor: template.primaryColor.trim() || '#004583',
        legalNote: template.legalNote.trim(),
        footer: template.footer.trim(),
      }
      await setDoc(
        doc(db, 'settings', 'invoice_template'),
        stampSyncMeta({
          ...clean,
          updatedBy: email ?? 'admin',
        }, email ?? 'admin'),
        { merge: true },
      )
      await recordSyncChange({
        entity: 'settings',
        entityId: 'invoice_template',
        operation: 'update',
        actor: email ?? 'admin',
        payload: clean as unknown as Record<string, unknown>,
      })
    } finally {
      setSavingTemplate(false)
    }
  }

  async function savePrinterSettings() {
    setSavingPrinter(true)
    try {
      const clean = {
        ...printer,
        printerName: printer.printerName.trim(),
        bluetoothMac: printer.bluetoothMac.trim(),
        networkIp: printer.networkIp.trim(),
        networkPort: Number(printer.networkPort) || 9100,
        footerMessage: printer.footerMessage.trim(),
      }
      await setDoc(
        doc(db, 'settings', 'printer'),
        stampSyncMeta(
          {
            ...clean,
            updatedBy: email ?? 'admin',
          },
          email ?? 'admin',
        ),
        { merge: true },
      )
      await recordSyncChange({
        entity: 'settings',
        entityId: 'printer',
        operation: 'update',
        actor: email ?? 'admin',
        payload: clean as unknown as Record<string, unknown>,
      })
    } finally {
      setSavingPrinter(false)
    }
  }

  return (
    <section>
      <PageHeader title="Ajustes" subtitle="Seguridad y configuracion" />
      <div className="aq-detail-card">
        <div className="aq-detail-grid">
          <div className="aq-detail-item"><strong>Usuario:</strong> {email ?? '—'}</div>
          <div className="aq-detail-item"><strong>Claim admin:</strong> {isAdmin ? 'true' : 'false'}</div>
          <div className="aq-detail-item"><strong>Proyecto:</strong> {import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'No configurado'}</div>
          <div className="aq-detail-item"><strong>Sistema:</strong> Aqualit System</div>
        </div>

        <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
          <label style={{ display: 'grid', gap: 4 }}>
            Umbral bajo inventario
            <input
              className="aq-input"
              type="number"
              min={0}
              value={settings.lowStockThreshold}
              onChange={(e) => setSettings((s) => ({ ...s, lowStockThreshold: Number(e.target.value) }))}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={settings.enforceStrongPasswords}
              onChange={(e) => setSettings((s) => ({ ...s, enforceStrongPasswords: e.target.checked }))}
            />
            Forzar contraseña fuerte
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={settings.maintenanceMode}
              onChange={(e) => setSettings((s) => ({ ...s, maintenanceMode: e.target.checked }))}
            />
            Modo mantenimiento
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            Umbral de desvío (metros)
            <input
              className="aq-input"
              type="number"
              min={10}
              max={500}
              value={settings.routeDeviationThresholdMeters}
              onChange={(e) => setSettings((s) => ({ ...s, routeDeviationThresholdMeters: Number(e.target.value) }))}
            />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            Velocidad simulación (ms por paso)
            <input
              className="aq-input"
              type="number"
              min={800}
              max={15000}
              step={100}
              value={settings.simulationTickMs}
              onChange={(e) => setSettings((s) => ({ ...s, simulationTickMs: Number(e.target.value) }))}
            />
          </label>
          <div>
            <button className="aq-btn aq-btn-primary" disabled={saving} onClick={() => void saveSettings()}>{saving ? 'Guardando...' : 'Guardar Ajustes'}</button>
          </div>
        </div>
      </div>

      <div className="aq-detail-card" style={{ marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>APIs Externas</h3>
        <p style={{ color: '#64748b', marginTop: 0 }}>Gestiona credenciales para Google Maps, Mapbox u otros proveedores.</p>

        <div style={{ display: 'grid', gap: 10 }}>
          {apiSettings.credentials.map((api, idx) => (
            <div key={api.id} style={{ border: '1px solid #dfe5f1', borderRadius: 10, padding: 10, display: 'grid', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={{ display: 'grid', gap: 4 }}>
                  Nombre
                  <input className="aq-input" value={api.name} onChange={(e) => updateCredential(idx, { name: e.target.value })} />
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  Proveedor
                  <select className="aq-input" value={api.provider} onChange={(e) => updateCredential(idx, { provider: e.target.value })}>
                    <option value="google_maps">Google Maps</option>
                    <option value="mapbox">Mapbox</option>
                    <option value="osrm">OSRM</option>
                  </select>
                </label>
              </div>
              <label style={{ display: 'grid', gap: 4 }}>
                API Key / Token
                <input className="aq-input" value={api.key} onChange={(e) => updateCredential(idx, { key: e.target.value })} />
              </label>
              <label style={{ display: 'grid', gap: 4 }}>
                Notas
                <input className="aq-input" value={api.notes ?? ''} onChange={(e) => updateCredential(idx, { notes: e.target.value })} />
              </label>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={api.enabled} onChange={(e) => updateCredential(idx, { enabled: e.target.checked })} />
                  Activa
                </label>
                <button className="aq-btn" onClick={() => removeCredential(idx)}>Eliminar</button>
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
          <button className="aq-btn" onClick={addCredential}>
            <span className="material-symbols-outlined">add</span>
            Nueva API
          </button>
          <button className="aq-btn aq-btn-primary" disabled={savingApis} onClick={() => void saveApiSettings()}>
            {savingApis ? 'Guardando APIs...' : 'Guardar APIs'}
          </button>
        </div>
      </div>

      <div className="aq-detail-card" style={{ marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Impresora</h3>
        <p style={{ color: '#64748b', marginTop: 0 }}>
          Configura la impresora térmica para ticket 55mm/80mm. Esta configuración la puede consumir la app móvil para imprimir.
        </p>

        <div style={{ display: 'grid', gap: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={printer.enabled} onChange={(e) => setPrinter((s) => ({ ...s, enabled: e.target.checked }))} />
            Impresión habilitada
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ display: 'grid', gap: 4 }}>
              Nombre de impresora
              <input className="aq-input" value={printer.printerName} onChange={(e) => setPrinter((s) => ({ ...s, printerName: e.target.value }))} />
            </label>
            <label style={{ display: 'grid', gap: 4 }}>
              Tipo de conexión
              <select className="aq-input" value={printer.connectionType} onChange={(e) => setPrinter((s) => ({ ...s, connectionType: e.target.value as PrinterSettings['connectionType'] }))}>
                <option value="bluetooth">Bluetooth</option>
                <option value="network">Red (IP)</option>
              </select>
            </label>
          </div>

          {printer.connectionType === 'bluetooth' ? (
            <label style={{ display: 'grid', gap: 4 }}>
              MAC Bluetooth
              <input className="aq-input" placeholder="00:11:22:33:44:55" value={printer.bluetoothMac} onChange={(e) => setPrinter((s) => ({ ...s, bluetoothMac: e.target.value }))} />
            </label>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: 8 }}>
              <label style={{ display: 'grid', gap: 4 }}>
                IP de impresora
                <input className="aq-input" placeholder="192.168.1.120" value={printer.networkIp} onChange={(e) => setPrinter((s) => ({ ...s, networkIp: e.target.value }))} />
              </label>
              <label style={{ display: 'grid', gap: 4 }}>
                Puerto
                <input className="aq-input" type="number" min={1} max={65535} value={printer.networkPort} onChange={(e) => setPrinter((s) => ({ ...s, networkPort: Number(e.target.value) }))} />
              </label>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <label style={{ display: 'grid', gap: 4 }}>
              Ancho de papel
              <select className="aq-input" value={printer.paperWidth} onChange={(e) => setPrinter((s) => ({ ...s, paperWidth: e.target.value as PrinterSettings['paperWidth'] }))}>
                <option value="55mm">55mm</option>
                <option value="80mm">80mm</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: 4 }}>
              Charset
              <select className="aq-input" value={printer.charset} onChange={(e) => setPrinter((s) => ({ ...s, charset: e.target.value as PrinterSettings['charset'] }))}>
                <option value="utf-8">UTF-8</option>
                <option value="cp437">CP437</option>
                <option value="cp850">CP850</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: 4 }}>
              Footer ticket
              <input className="aq-input" value={printer.footerMessage} onChange={(e) => setPrinter((s) => ({ ...s, footerMessage: e.target.value }))} />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={printer.autoCut} onChange={(e) => setPrinter((s) => ({ ...s, autoCut: e.target.checked }))} />
              Corte automático
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={printer.printLogo} onChange={(e) => setPrinter((s) => ({ ...s, printLogo: e.target.checked }))} />
              Imprimir logo
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={printer.lockInvoicePresetA4} onChange={(e) => setPrinter((s) => ({ ...s, lockInvoicePresetA4: e.target.checked }))} />
              Preset A4 bloqueado (factura)
            </label>
          </div>
          {printer.lockInvoicePresetA4 && (
            <p style={{ margin: 0, color: '#b45309', fontSize: 12 }}>
              El formato de factura está bloqueado en estilo A4. Desactiva este check para editarlo.
            </p>
          )}

          <div>
            <button className="aq-btn aq-btn-primary" disabled={savingPrinter} onClick={() => void savePrinterSettings()}>
              {savingPrinter ? 'Guardando impresora...' : 'Guardar Impresora'}
            </button>
          </div>
        </div>
      </div>

      <div className="aq-detail-card" style={{ marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Formato de Factura</h3>
        <p style={{ color: '#64748b', marginTop: 0 }}>Personaliza el estilo e información que aparece en el detalle/PDF de facturas.</p>

        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ display: 'grid', gap: 4 }}>
              Nombre comercial
              <input disabled={printer.lockInvoicePresetA4} className="aq-input" value={template.companyName} onChange={(e) => setTemplate((s) => ({ ...s, companyName: e.target.value }))} />
            </label>
            <label style={{ display: 'grid', gap: 4 }}>
              RNC / RFC
              <input disabled={printer.lockInvoicePresetA4} className="aq-input" value={template.rnc} onChange={(e) => setTemplate((s) => ({ ...s, rnc: e.target.value }))} />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ display: 'grid', gap: 4 }}>
              Teléfono
              <input disabled={printer.lockInvoicePresetA4} className="aq-input" value={template.phone} onChange={(e) => setTemplate((s) => ({ ...s, phone: e.target.value }))} />
            </label>
            <label style={{ display: 'grid', gap: 4 }}>
              Correo
              <input disabled={printer.lockInvoicePresetA4} className="aq-input" value={template.email} onChange={(e) => setTemplate((s) => ({ ...s, email: e.target.value }))} />
            </label>
          </div>
          <label style={{ display: 'grid', gap: 4 }}>
            Dirección
            <input disabled={printer.lockInvoicePresetA4} className="aq-input" value={template.address} onChange={(e) => setTemplate((s) => ({ ...s, address: e.target.value }))} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 8, alignItems: 'center' }}>
            <label style={{ display: 'grid', gap: 4 }}>
              Color principal
              <input disabled={printer.lockInvoicePresetA4} className="aq-input" type="color" value={template.primaryColor} onChange={(e) => setTemplate((s) => ({ ...s, primaryColor: e.target.value }))} />
            </label>
            <code>{template.primaryColor}</code>
          </div>
          <label style={{ display: 'grid', gap: 4 }}>
            Nota legal
            <input disabled={printer.lockInvoicePresetA4} className="aq-input" value={template.legalNote} onChange={(e) => setTemplate((s) => ({ ...s, legalNote: e.target.value }))} />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            Pie de página
            <input disabled={printer.lockInvoicePresetA4} className="aq-input" value={template.footer} onChange={(e) => setTemplate((s) => ({ ...s, footer: e.target.value }))} />
          </label>

          <div style={{ marginTop: 8 }}>
            <h4 style={{ margin: '0 0 8px 0' }}>Vista previa en vivo</h4>
            <div
              style={{
                border: '1px solid #d5deef',
                borderRadius: 12,
                background: '#eef1f7',
                padding: 14,
                display: 'grid',
                gap: 10,
              }}
            >
              <div style={{ border: '1px solid #d5deef', borderRadius: 10, background: '#fff', padding: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 10, alignItems: 'center', borderBottom: `2px solid ${template.primaryColor || '#004583'}`, paddingBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: template.primaryColor || '#004583', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 900 }}>🛒</div>
                    <div>
                      <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1, color: template.primaryColor || '#004583' }}>{template.companyName || 'Ventas Pro'}</div>
                      <div style={{ color: '#5b6472', fontSize: 10, letterSpacing: '.12em' }}>SOLUCIONES POS DE CONFIANZA</div>
                    </div>
                  </div>
                  <div style={{ justifySelf: 'end', color: '#334155', fontSize: 11, textAlign: 'right' }}>
                    <div>{template.address || 'Dirección comercial'}</div>
                    <div>{template.phone || 'Teléfono'}</div>
                    <div>{template.email || 'Correo'}</div>
                    <div><strong>RNC:</strong> {template.rnc || '—'}</div>
                  </div>
                </div>

                <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 900, color: template.primaryColor || '#004583', fontSize: 28, marginBottom: 6 }}>FACTURA</div>
                    <div style={{ fontSize: 12 }}><strong>Factura #:</strong> FAC-000123</div>
                    <div style={{ fontSize: 12 }}><strong>Fecha:</strong> 14 de mayo de 2024</div>
                    <div style={{ fontSize: 12 }}><strong>Hora:</strong> 14:32</div>
                    <div style={{ fontSize: 12 }}><strong>Vendedor:</strong> Carlos Méndez</div>
                    <div style={{ fontSize: 12, marginTop: 4 }}><strong>Estado:</strong> <span style={{ background: '#FFE8A3', color: '#664D00', padding: '2px 8px', borderRadius: 6, fontWeight: 700 }}>PENDIENTE</span></div>
                  </div>
                  <div style={{ background: '#f4f8ff', border: '1px solid #c8d8f0', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontWeight: 900, color: template.primaryColor || '#004583', marginBottom: 6 }}>CLIENTE</div>
                    <div style={{ fontWeight: 700 }}>Corporación Tecnológica S.A.</div>
                    <div><strong>RNC:</strong> 123456789</div>
                    <div><strong>Teléfono:</strong> 809-000-0000</div>
                    <div><strong>Email:</strong> facturacion@corptech.com</div>
                    <div><strong>Dirección:</strong> Av. Núñez de Cáceres 45</div>
                  </div>
                </div>

                <div style={{ marginTop: 10, border: '1px solid #d5deef', borderRadius: 8, overflow: 'hidden' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '.4fr 1.4fr .7fr .9fr .9fr', background: template.primaryColor || '#004583', color: '#fff', fontWeight: 700, fontSize: 11 }}>
                    <div style={{ padding: '8px 10px' }}>#</div>
                    <div style={{ padding: '8px 10px' }}>DESCRIPCIÓN</div>
                    <div style={{ padding: '8px 10px' }}>CANT.</div>
                    <div style={{ padding: '8px 10px' }}>PRECIO</div>
                    <div style={{ padding: '8px 10px' }}>SUBTOTAL</div>
                  </div>
                  {[
                    ['1', 'Monitor LED 24" UltraWide', '2', '2,250.00', '4,500.00'],
                    ['2', 'Teclado Mecánico RGB', '1', '1,250.00', '1,250.00'],
                    ['3', 'Cable HDMI 4K (2m)', '3', '150.00', '450.00'],
                  ].map((r) => (
                    <div key={r[0]} style={{ display: 'grid', gridTemplateColumns: '.4fr 1.4fr .7fr .9fr .9fr', fontSize: 11, borderTop: '1px solid #e4e8f5' }}>
                      <div style={{ padding: '7px 10px' }}>{r[0]}</div>
                      <div style={{ padding: '7px 10px' }}>{r[1]}</div>
                      <div style={{ padding: '7px 10px' }}>{r[2]}</div>
                      <div style={{ padding: '7px 10px' }}>{r[3]}</div>
                      <div style={{ padding: '7px 10px' }}>{r[4]}</div>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10 }}>
                  <div style={{ border: '1px solid #d5deef', borderRadius: 8, padding: 10, background: '#f4f8ff', fontSize: 11 }}>
                    <div style={{ fontWeight: 900, color: template.primaryColor || '#004583', marginBottom: 4 }}>OBSERVACIONES</div>
                    {template.legalNote || 'Gracias por su preferencia.'}
                    <br />
                    {template.footer || 'Documento generado electrónicamente.'}
                  </div>
                  <div style={{ border: '1px solid #d5deef', borderRadius: 8, overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', fontSize: 12 }}><span>Subtotal:</span><strong>RD$ 6,200.00</strong></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', fontSize: 12 }}><span>ITBIS (18%):</span><strong>RD$ 1,116.00</strong></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 10px', fontSize: 15, background: template.primaryColor || '#004583', color: '#fff', fontWeight: 900 }}><span>TOTAL:</span><span>RD$ 7,316.00</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div>
            <button className="aq-btn aq-btn-primary" disabled={savingTemplate || printer.lockInvoicePresetA4} onClick={() => void saveInvoiceTemplate()}>
              {savingTemplate ? 'Guardando formato...' : 'Guardar Formato de Factura'}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}



