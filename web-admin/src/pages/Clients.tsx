import { collection, deleteDoc, doc, setDoc } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useClientsRealtime } from '../hooks/useRealtimeCollections'
import { formatCurrency } from '../lib/format'
import { recordSyncChange, stampSyncMeta } from '../lib/sync'
import type { ClientDoc } from '../types'

type Row = { id: string; data: ClientDoc }

type ClientForm = {
  name: string
  contactName: string
  businessName: string
  rnc: string
  email: string
  phone: string
  mobile: string
  address: string
  zone: string
  businessType: string
  paymentTerms: string
  paymentMethodDefault: string
  creditLimit: string
  daysToPay: string
  consignmentDaysDefault: string
  lat: string
  lng: string
}

const EMPTY_FORM: ClientForm = {
  name: '',
  contactName: '',
  businessName: '',
  rnc: '',
  email: '',
  phone: '',
  mobile: '',
  address: '',
  zone: '',
  businessType: 'colmado',
  paymentTerms: 'credito',
  paymentMethodDefault: 'efectivo',
  creditLimit: '0',
  daysToPay: '10',
  consignmentDaysDefault: '10',
  lat: '',
  lng: '',
}

function onlyDigits(v: string) {
  return v.replace(/\D+/g, '')
}

function formatPhoneRD(v: string) {
  const d = onlyDigits(v).slice(0, 10)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
}

function formatRnc(v: string) {
  const d = onlyDigits(v).slice(0, 11)
  if (d.length <= 1) return d
  if (d.length <= 8) return `${d.slice(0, 1)}-${d.slice(1)}`
  return `${d.slice(0, 1)}-${d.slice(1, 8)}-${d.slice(8)}`
}

function isValidPhoneRD(v: string) {
  return onlyDigits(v).length === 10
}

function isValidRnc(v: string) {
  const len = onlyDigits(v).length
  return len === 9 || len === 11
}

function getCreatorName(user: { displayName?: string | null; email?: string | null; name?: string | null } | null) {
  if (!user) return 'Usuario'
  const displayName = user.displayName?.trim()
  if (displayName) return displayName
  const name = user.name?.trim()
  if (name) return name
  const emailPrefix = user.email?.split('@')[0]?.trim()
  if (emailPrefix) return emailPrefix
  return 'Usuario'
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label style={{ display: 'grid', gap: 4 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
        {label}{required ? ' *' : ''}
      </span>
      {children}
    </label>
  )
}

export function ClientsPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [params] = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<ClientForm>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof ClientForm, string>>>({})
  const clientsRt = useClientsRealtime()
  const { user, ready: authReady } = useAuth()

  useEffect(() => {
    setRows(clientsRt.rows as Row[])
    setLoading(clientsRt.loading)
    setError(clientsRt.error)
  }, [clientsRt.rows, clientsRt.loading, clientsRt.error])

  useEffect(() => {
    const sq = params.get('q')
    if (sq) setQ(sq)
  }, [params])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return rows
    return rows.filter((r) =>
      (r.data.name ?? '').toLowerCase().includes(s)
      || (r.data.businessName ?? '').toLowerCase().includes(s)
      || (r.data.phone ?? '').toLowerCase().includes(s)
      || (r.data.mobile ?? '').toLowerCase().includes(s)
      || (r.data.rnc ?? '').toLowerCase().includes(s),
    )
  }, [rows, q])

  function openCreate() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setShowForm(true)
  }

  function openEdit(row: Row) {
    setEditingId(row.id)
    setForm({
      name: row.data.name ?? '',
      contactName: row.data.contactName ?? row.data.name ?? '',
      businessName: row.data.businessName ?? '',
      rnc: row.data.rnc ?? '',
      email: row.data.email ?? '',
      phone: row.data.phone ?? '',
      mobile: row.data.mobile ?? '',
      address: row.data.address ?? '',
      zone: row.data.zone ?? '',
      businessType: row.data.businessType ?? 'colmado',
      paymentTerms: row.data.paymentTerms ?? 'credito',
      paymentMethodDefault: row.data.paymentMethodDefault ?? 'efectivo',
      creditLimit: String(row.data.creditLimit ?? 0),
      daysToPay: String(row.data.daysToPay ?? 10),
      consignmentDaysDefault: String(row.data.consignmentDaysDefault ?? 10),
      lat: typeof row.data.geo?.lat === 'number' ? String(row.data.geo.lat) : '',
      lng: typeof row.data.geo?.lng === 'number' ? String(row.data.geo.lng) : '',
    })
    setShowForm(true)
  }

  async function saveClient() {
    if (!authReady) {
      window.alert('La sesión aún se está validando. Intenta de nuevo en unos segundos.')
      return
    }
    if (!user?.uid) {
      window.alert('Debes iniciar sesión para crear o editar clientes.')
      return
    }

    const nextErrors: Partial<Record<keyof ClientForm, string>> = {}
    if (!form.businessName.trim() || !form.rnc.trim() || !form.phone.trim() || !form.address.trim()) {
      if (!form.businessName.trim()) nextErrors.businessName = 'Requerido'
      if (!form.rnc.trim()) nextErrors.rnc = 'Requerido'
      if (!form.phone.trim()) nextErrors.phone = 'Requerido'
      if (!form.address.trim()) nextErrors.address = 'Requerido'
    }
    if (form.rnc.trim() && !isValidRnc(form.rnc)) {
      nextErrors.rnc = 'RNC/Cédula debe tener 9 u 11 dígitos'
    }
    if (form.phone.trim() && !isValidPhoneRD(form.phone)) {
      nextErrors.phone = 'Teléfono debe tener 10 dígitos'
    }
    if (form.mobile.trim() && !isValidPhoneRD(form.mobile)) {
      nextErrors.mobile = 'Celular debe tener 10 dígitos'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      window.alert('Hay campos inválidos. Revisa los mensajes en rojo.')
      return
    }
    setFieldErrors({})

    setSaving(true)
    try {
      const clientId = editingId ?? doc(collection(db, 'clients')).id
      const existingClient = editingId ? rows.find((row) => row.id === editingId)?.data : undefined
      const now = Date.now()
      const lat = form.lat.trim() === '' ? undefined : Number(form.lat)
      const lng = form.lng.trim() === '' ? undefined : Number(form.lng)
      const geo = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined

      const payload: ClientDoc = {
        uuid: clientId,
        name: form.name.trim() || form.contactName.trim() || form.businessName.trim(),
        contactName: form.contactName.trim(),
        businessName: form.businessName.trim(),
        rnc: form.rnc.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        mobile: form.mobile.trim(),
        address: form.address.trim(),
        zone: form.zone.trim(),
        businessType: form.businessType,
        paymentTerms: form.paymentTerms,
        paymentMethodDefault: form.paymentMethodDefault,
        creditLimit: Number(form.creditLimit) || 0,
        daysToPay: Number(form.daysToPay) || 0,
        consignmentDaysDefault: Number(form.consignmentDaysDefault) || 10,
        geo,
        createdBy: editingId ? existingClient?.createdBy : user.uid,
        createdByName: editingId ? existingClient?.createdByName : getCreatorName(user as typeof user & { name?: string | null }),
        createdAt: editingId ? existingClient?.createdAt : now,
        updatedAt: now,
      }

      await setDoc(
        doc(db, 'clients', clientId),
        stampSyncMeta(
          {
            ...payload as unknown as Record<string, unknown>,
            ...(editingId ? {} : { balance: 0 }),
          },
          'web-admin',
        ),
        { merge: true },
      )

      await recordSyncChange({
        entity: 'clients',
        entityId: clientId,
        operation: editingId ? 'update' : 'create',
        actor: user.uid,
        payload: payload as unknown as Record<string, unknown>,
      })

      setShowForm(false)
      setEditingId(null)
      setForm(EMPTY_FORM)
    } finally {
      setSaving(false)
    }
  }

  async function removeClient(id: string, name?: string) {
    const ok = window.confirm(`¿Eliminar cliente "${name ?? id}"? Esta acción no se puede deshacer.`)
    if (!ok) return
    setDeletingId(id)
    try {
      await deleteDoc(doc(db, 'clients', id))
      await recordSyncChange({ entity: 'clients', entityId: id, operation: 'delete', actor: 'web-admin' })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section>
      <PageHeader title="Clientes" subtitle="Base comercial de clientes" />
      <div className="aq-filters" style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, negocio, RNC, teléfono o celular" />
        <button className="aq-btn aq-btn-primary" onClick={openCreate}>Nuevo cliente</button>
      </div>

      {showForm && (
        <div className="aq-detail-card" style={{ marginBottom: 12 }}>
          <h3 style={{ marginTop: 0 }}>{editingId ? 'Editar cliente' : 'Nuevo cliente'}</h3>
          <p style={{ marginTop: -6 }}>
            Campos alineados con Orden de Pedido y Consignación: negocio, RNC, contacto, teléfonos, tipo y ubicación.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <Field label="Nombre del cliente (contacto)"><input className="aq-input" value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} /></Field>
            <Field label="Nombre de contacto"><input className="aq-input" value={form.contactName} onChange={(e) => setForm((s) => ({ ...s, contactName: e.target.value }))} /></Field>
            <Field label="Nombre del negocio" required><div><input className="aq-input" value={form.businessName} onChange={(e) => setForm((s) => ({ ...s, businessName: e.target.value }))} />{fieldErrors.businessName ? <small style={{ color: '#b91c1c' }}>{fieldErrors.businessName}</small> : null}</div></Field>
            <Field label="RNC / Cédula" required><div><input className="aq-input" value={form.rnc} onChange={(e) => setForm((s) => ({ ...s, rnc: formatRnc(e.target.value) }))} />{fieldErrors.rnc ? <small style={{ color: '#b91c1c' }}>{fieldErrors.rnc}</small> : null}</div></Field>
            <Field label="Correo"><input className="aq-input" type="email" value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} /></Field>
            <Field label="Teléfono" required><div><input className="aq-input" value={form.phone} onChange={(e) => setForm((s) => ({ ...s, phone: formatPhoneRD(e.target.value) }))} />{fieldErrors.phone ? <small style={{ color: '#b91c1c' }}>{fieldErrors.phone}</small> : null}</div></Field>
            <Field label="Celular"><div><input className="aq-input" value={form.mobile} onChange={(e) => setForm((s) => ({ ...s, mobile: formatPhoneRD(e.target.value) }))} />{fieldErrors.mobile ? <small style={{ color: '#b91c1c' }}>{fieldErrors.mobile}</small> : null}</div></Field>
            <Field label="Dirección" required><div><input className="aq-input" value={form.address} onChange={(e) => setForm((s) => ({ ...s, address: e.target.value }))} />{fieldErrors.address ? <small style={{ color: '#b91c1c' }}>{fieldErrors.address}</small> : null}</div></Field>
            <Field label="Zona"><input className="aq-input" value={form.zone} onChange={(e) => setForm((s) => ({ ...s, zone: e.target.value }))} /></Field>
            <Field label="Tipo de negocio"><select className="aq-input" value={form.businessType} onChange={(e) => setForm((s) => ({ ...s, businessType: e.target.value }))}>
              <option value="colmado">Colmado</option>
              <option value="minimarket">Mini market</option>
              <option value="almacen">Almacén</option>
              <option value="liquor_store">Liquor store</option>
              <option value="otro">Otro</option>
            </select></Field>
            <Field label="Término de pago"><select className="aq-input" value={form.paymentTerms} onChange={(e) => setForm((s) => ({ ...s, paymentTerms: e.target.value }))}>
              <option value="efectivo">Efectivo</option>
              <option value="transferencia">Transferencia</option>
              <option value="credito">Crédito</option>
              <option value="consignacion">Consignación</option>
            </select></Field>
            <Field label="Método de pago por defecto"><select className="aq-input" value={form.paymentMethodDefault} onChange={(e) => setForm((s) => ({ ...s, paymentMethodDefault: e.target.value }))}>
              <option value="efectivo">Efectivo</option>
              <option value="transferencia">Transferencia</option>
              <option value="credito">Crédito</option>
            </select></Field>
            <Field label="Límite de crédito"><input className="aq-input" type="number" min={0} step="0.01" value={form.creditLimit} onChange={(e) => setForm((s) => ({ ...s, creditLimit: e.target.value }))} /></Field>
            <Field label="Días para pagar"><input className="aq-input" type="number" min={0} value={form.daysToPay} onChange={(e) => setForm((s) => ({ ...s, daysToPay: e.target.value }))} /></Field>
            <Field label="Días consignación (default)"><input className="aq-input" type="number" min={1} value={form.consignmentDaysDefault} onChange={(e) => setForm((s) => ({ ...s, consignmentDaysDefault: e.target.value }))} /></Field>
            <Field label="Latitud (mapa)"><input className="aq-input" type="number" step="0.000001" value={form.lat} onChange={(e) => setForm((s) => ({ ...s, lat: e.target.value }))} /></Field>
            <Field label="Longitud (mapa)"><input className="aq-input" type="number" step="0.000001" value={form.lng} onChange={(e) => setForm((s) => ({ ...s, lng: e.target.value }))} /></Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'end', gap: 8, marginTop: 10 }}>
            <button className="aq-btn" onClick={() => setShowForm(false)}>Cancelar</button>
            <button className="aq-btn aq-btn-primary" disabled={saving} onClick={() => void saveClient()}>{saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear cliente'}</button>
          </div>
        </div>
      )}

      <div className="aq-panel">
        <div className="aq-grid-header" style={{ gridTemplateColumns: '1.3fr .8fr .8fr .8fr 1fr' }}>
          <div>Cliente</div><div>Tipo</div><div>Términos</div><div>Límite</div><div>Acción</div>
        </div>
        <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin clientes." />
        {!loading && !error && filtered.map((r) => (
          <div key={r.id} className="aq-grid-row" style={{ gridTemplateColumns: '1.3fr .8fr .8fr .8fr 1fr' }}>
            <div><div className="aq-strong">{r.data.businessName ?? r.data.name ?? '—'}</div><div className="aq-sub">{r.data.rnc ?? 'RNC —'} · {r.data.phone ?? 'Tel —'}</div></div>
            <div>{r.data.businessType ?? '—'}</div>
            <div>{r.data.paymentTerms ?? '—'}</div>
            <div>{formatCurrency(r.data.creditLimit)}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Link to={`/clients/${r.id}`}>Ver detalle</Link>
              <button className="aq-btn" onClick={() => openEdit(r)}>Editar</button>
              <button className="aq-icon-danger" title="Eliminar" aria-label="Eliminar" disabled={deletingId === r.id} onClick={() => void removeClient(r.id, r.data.businessName ?? r.data.name)}>×</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}


