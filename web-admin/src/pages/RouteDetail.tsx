import { collection, doc, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useClientsRealtime, useUsersRealtime, useVendorLocationsRealtime } from '../hooks/useRealtimeCollections'
import { formatDate } from '../lib/format'
import { downloadCsv } from '../lib/csv'
import type { ClientDoc, RouteDoc, RouteEventDoc, UserDoc, VendorLocationDoc } from '../types'

type StopItem = { clientId?: string; name?: string; address?: string; sequence?: number; eta?: string; status?: string }
type EventRow = { id: string; data: RouteEventDoc }
type ClientOption = { id: string; name: string; address: string }

function normalizeStops(route: RouteDoc | null): StopItem[] {
  if (!route || !Array.isArray(route.stops)) return []
  return route.stops.map((s, idx) => {
    const v = (s ?? {}) as Record<string, unknown>
    return {
      clientId: String(v.clientId ?? `CLI-${idx + 1}`),
      name: String(v.clientName ?? v.name ?? `Parada ${idx + 1}`),
      address: String(v.address ?? 'Direccion no definida'),
      sequence: Number(v.sequence ?? idx + 1),
      eta: String(v.eta ?? '--:--'),
      status: String(v.status ?? 'pendiente'),
    }
  })
}

function humanEvent(type?: string) {
  switch (type) {
    case 'route_started': return 'Ruta iniciada'
    case 'arrived_stop': return 'Llegada a parada'
    case 'left_stop': return 'Salida de parada'
    case 'delivered_stop': return 'Entrega completada'
    case 'route_paused': return 'Ruta pausada'
    case 'route_resumed': return 'Ruta reanudada'
    case 'route_finished': return 'Ruta finalizada'
    default: return type ?? 'Evento'
  }
}

function humanRouteStatus(raw?: string) {
  const s = String(raw ?? '').toLowerCase()
  if (!s) return '—'
  if (s === 'in_progress' || s.includes('progress') || s.includes('act')) return 'EN RUTA'
  if (s.includes('comp') || s.includes('finish')) return 'COMPLETADA'
  if (s.includes('pend')) return 'PENDIENTE'
  return s.toUpperCase()
}


export function RouteDetailPage() {
  const { id = '' } = useParams()
  const [route, setRoute] = useState<RouteDoc | null>(null)
  const [vendorLocation, setVendorLocation] = useState<VendorLocationDoc | null>(null)
  const [events, setEvents] = useState<EventRow[]>([])
  const [vendors, setVendors] = useState<Array<{ id: string; data: UserDoc }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [editingStops, setEditingStops] = useState(false)
  const [stopsDraft, setStopsDraft] = useState<StopItem[]>([])
  const [selectedClientId, setSelectedClientId] = useState('')
  const [savingStops, setSavingStops] = useState(false)
  const usersRt = useUsersRealtime()
  const clientsRt = useClientsRealtime()
  const vendorLocationsRt = useVendorLocationsRealtime()

  useEffect(() => {
    return onSnapshot(
      doc(db, 'routes', id),
      (snap) => {
        setRoute(snap.exists() ? (snap.data() as RouteDoc) : null)
        setLoading(false)
      },
      (e) => {
        setError(e.message)
        setLoading(false)
      },
    )
  }, [id])

  useEffect(() => {
    const list = (usersRt.rows as Array<{ id: string; data: UserDoc }>)
      .filter((u) => String(u.data.role ?? '').toLowerCase().includes('vendor'))
    setVendors(list)
  }, [usersRt.rows])

  useEffect(() => {
    if (!route?.vendorUid) {
      setVendorLocation(null)
      return
    }
    const row = (vendorLocationsRt.rows as Array<{ id: string; data: VendorLocationDoc }>)
      .find((r) => r.id === route.vendorUid || r.data.uid === route.vendorUid)
    setVendorLocation(row?.data ?? null)
  }, [route?.vendorUid, vendorLocationsRt.rows])

  useEffect(() => {
    const routeKey = route?.routeId ?? id
    if (!routeKey) {
      setEvents([])
      return
    }

    let unsub: (() => void) | null = null
    unsub = onSnapshot(
      query(collection(db, 'route_events'), where('routeId', '==', routeKey), orderBy('timestamp', 'desc')),
      (snap) => setEvents(snap.docs.map((d) => ({ id: d.id, data: d.data() as RouteEventDoc }))),
      (e) => {
        const msg = String(e?.message ?? '')
        if (!msg.toLowerCase().includes('requires an index')) {
          setError(msg)
          return
        }
        unsub?.()
        unsub = onSnapshot(
          query(collection(db, 'route_events'), where('routeId', '==', routeKey)),
          (snap) => {
            const rows = snap.docs.map((d) => ({ id: d.id, data: d.data() as RouteEventDoc }))
            rows.sort((a, b) => Number(b.data.timestamp ?? b.data.createdAt ?? 0) - Number(a.data.timestamp ?? a.data.createdAt ?? 0))
            setEvents(rows)
          },
          (fallbackErr) => setError(fallbackErr.message),
        )
      },
    )

    return () => {
      unsub?.()
    }
  }, [route?.routeId, id])

  const stops = useMemo(() => normalizeStops(route), [route])
  const clients = useMemo(() => clientsRt.rows as Array<{ id: string; data: ClientDoc }>, [clientsRt.rows])
  const clientOptions = useMemo<ClientOption[]>(() => {
    return clients.map((c) => ({
      id: c.id,
      name: String(c.data.businessName ?? c.data.name ?? c.id),
      address: String(c.data.address ?? 'Direccion no definida'),
    }))
  }, [clients])

  const deliveredStops = useMemo(() => {
    const set = new Set<number>()
    for (const e of events) {
      if (e.data.type === 'delivered_stop' && typeof e.data.stopIndex === 'number') set.add(e.data.stopIndex)
    }
    return set.size
  }, [events])

  const progress = useMemo(() => {
    if (!stops.length) return 0
    return Math.max(0, Math.min(100, Math.round((deliveredStops / stops.length) * 100)))
  }, [stops.length, deliveredStops])

  const lastEvent = events[0]?.data
  const currentStopLabel = typeof vendorLocation?.currentStopIndex === 'number'
    ? `${vendorLocation.currentStopIndex + 1}`
    : '—'
  const renderedStops = editingStops ? stopsDraft : stops

  async function reassignVendor(vendorUid: string) {
    if (!route || !vendorUid) return
    setSaving(true)
    try {
      await updateDoc(doc(db, 'routes', id), { vendorUid, updatedAt: Date.now() })
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!editingStops) {
      setStopsDraft(stops)
      setSelectedClientId('')
    }
  }, [editingStops, stops])

  function beginEditStops() {
    setStopsDraft(stops)
    setSelectedClientId('')
    setEditingStops(true)
  }

  function removeDraftStop(index: number) {
    setStopsDraft((prev) => prev.filter((_, idx) => idx !== index).map((s, idx) => ({ ...s, sequence: idx + 1 })))
  }

  function addDraftStopFromClient(clientId: string) {
    if (!clientId) return
    const client = clientOptions.find((c) => c.id === clientId)
    if (!client) return
    setStopsDraft((prev) => {
      if (prev.some((s) => s.clientId === client.id)) return prev
      return [
        ...prev,
        {
          clientId: client.id,
          name: client.name,
          address: client.address,
          sequence: prev.length + 1,
          eta: '--:--',
          status: 'pendiente',
        },
      ]
    })
    setSelectedClientId('')
  }

  async function saveStops() {
    if (!route) return
    setSavingStops(true)
    try {
      const cleanStops = stopsDraft.map((s, idx) => ({
        clientId: s.clientId ?? `CLI-${idx + 1}`,
        clientName: s.name ?? `Parada ${idx + 1}`,
        name: s.name ?? `Parada ${idx + 1}`,
        address: s.address ?? 'Direccion no definida',
        sequence: idx + 1,
        eta: s.eta ?? '--:--',
        status: s.status ?? 'pendiente',
      }))
      await updateDoc(doc(db, 'routes', id), {
        stops: cleanStops,
        totalStops: cleanStops.length,
        stopsCount: cleanStops.length,
        updatedAt: Date.now(),
      })
      setEditingStops(false)
    } finally {
      setSavingStops(false)
    }
  }

  function exportManifest() {
    if (!route) return
    const header = ['Ruta', 'Vendedor', 'Orden', 'Cliente', 'Direccion', 'ETA', 'Estado']
    const body = stops.map((s) => [
      route.routeId ?? id,
      route.vendorUid ?? '',
      String(s.sequence ?? ''),
      s.name ?? '',
      s.address ?? '',
      s.eta ?? '',
      s.status ?? '',
    ])
    downloadCsv(`manifiesto-${route.routeId ?? id}.csv`, [header, ...body])
  }

  return (
    <section>
      <PageHeader title="Detalle de ruta" subtitle={id} backTo="/routes" />
      <ListState loading={loading} error={error} empty={!loading && !error && !route} emptyText="Ruta no encontrada." />
      {route && (
        <>
          <div className="aq-route-detail-head">
            <div>
              <span className="aq-route-id">{route.routeId ?? id}</span>
              <h2>{route.name ?? route.label ?? 'Ruta sin nombre'}</h2>
              <p>Vendedor: {route.vendorUid ?? '—'} | Actualizado: {formatDate(route.updatedAt)}</p>
            </div>
            <div className="aq-route-actions">
              <select className="aq-input" style={{ minWidth: 220 }} value={route.vendorUid ?? ''} onChange={(e) => void reassignVendor(e.target.value)} disabled={saving}>
                <option value="">Selecciona vendedor</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.data.name ?? v.data.email ?? v.id}</option>)}
              </select>
              {!editingStops && <button className="aq-btn" onClick={beginEditStops}>Editar ruta</button>}
              <button className="aq-btn aq-btn-primary" onClick={exportManifest}>Exportar Manifiesto</button>
            </div>
          </div>

          <div className="aq-route-detail-grid">
            <article className="aq-route-progress-card">
              <h3>Estado del Recorrido</h3>
              <div className="aq-route-progress-circle">
                <svg viewBox="0 0 120 120" className="aq-route-ring">
                  <circle cx="60" cy="60" r="52" />
                  <circle cx="60" cy="60" r="52" strokeDasharray="326.7" strokeDashoffset={326.7 - (326.7 * progress) / 100} className="aq-ring-fill" />
                </svg>
                <div><strong>{progress}%</strong><span>Completado</span></div>
              </div>
              <div className="aq-route-progress-numbers">
                <div><p>Entregas</p><strong>{deliveredStops} / {stops.length || 0}</strong></div>
                <div><p>Pendientes</p><strong>{Math.max(0, (stops.length || 0) - deliveredStops)}</strong></div>
              </div>
              <div className="aq-route-progress-numbers">
                <div><p>Estado actual</p><strong>{humanRouteStatus(vendorLocation?.routeStatus ?? route.status)}</strong></div>
                <div><p>Parada actual</p><strong>{currentStopLabel}</strong></div>
              </div>
            </article>

            <article className="aq-route-map-card">
              <div className="aq-route-map-chip">
                <span className="material-symbols-outlined">location_on</span>
                <div>
                  <p>Ubicacion actual</p>
                  <strong>
                    {typeof vendorLocation?.lat === 'number' && typeof vendorLocation?.lng === 'number'
                      ? `${vendorLocation.lat.toFixed(5)}, ${vendorLocation.lng.toFixed(5)}`
                      : 'Sin posicion en tiempo real'}
                  </strong>
                </div>
              </div>
              <div className="aq-route-map-chip" style={{ marginTop: 12 }}>
                <span className="material-symbols-outlined">history</span>
                <div>
                  <p>Ultimo evento</p>
                  <strong>{humanEvent(lastEvent?.type)}</strong>
                  <p className="aq-sub">{formatDate(lastEvent?.timestamp ?? lastEvent?.createdAt)}</p>
                </div>
              </div>
            </article>
          </div>

          <div className="aq-panel" style={{ marginTop: 14 }}>
            {editingStops && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: 8, marginBottom: 10 }}>
                <select className="aq-input" value={selectedClientId} onChange={(e) => setSelectedClientId(e.target.value)}>
                  <option value="">Agregar cliente a la ruta...</option>
                  {clientOptions
                    .filter((c) => !stopsDraft.some((s) => s.clientId === c.id))
                    .map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button className="aq-btn" onClick={() => addDraftStopFromClient(selectedClientId)} disabled={!selectedClientId}>Agregar</button>
                <button className="aq-btn aq-btn-primary" onClick={() => void saveStops()} disabled={savingStops}>{savingStops ? 'Guardando...' : 'Guardar cambios'}</button>
                <button className="aq-btn" onClick={() => setEditingStops(false)} disabled={savingStops}>Cancelar</button>
              </div>
            )}
            <div className="aq-grid-header" style={{ gridTemplateColumns: '.5fr 1fr 1.3fr .8fr .8fr' }}>
              <div>Orden</div><div>Cliente</div><div>Direccion</div><div>Hora</div><div>Estado</div>
            </div>
            <ListState loading={false} error={null} empty={renderedStops.length === 0} emptyText="Ruta sin paradas registradas." />
            {renderedStops.map((stop, idx) => {
              const delivered = events.some((e) => e.data.type === 'delivered_stop' && e.data.stopIndex === idx)
              const arrived = events.some((e) => e.data.type === 'arrived_stop' && e.data.stopIndex === idx)
              const state = delivered ? 'entregado' : arrived ? 'en parada' : String(stop.status ?? 'pendiente').toLowerCase()
              const tag = state.includes('entreg') ? 'ok' : state.includes('parada') ? 'info' : 'warn'
              return (
                <div key={`${stop.sequence}-${stop.clientId}`} className="aq-grid-row" style={{ gridTemplateColumns: '.5fr 1fr 1.3fr .8fr .8fr' }}>
                  <div className="aq-strong">{String(stop.sequence).padStart(2, '0')}</div>
                  <div><div className="aq-strong">{stop.name}</div><div className="aq-sub">{stop.clientId}</div></div>
                  <div>{stop.address}</div>
                  <div>{stop.eta}</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className={`aq-status ${tag}`}>{state.toUpperCase()}</span>
                    {editingStops && <button className="aq-btn" style={{ padding: '4px 8px' }} onClick={() => removeDraftStop(idx)}>Quitar</button>}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="aq-panel" style={{ marginTop: 14 }}>
            <div className="aq-grid-header" style={{ gridTemplateColumns: '1fr .6fr .6fr .9fr' }}>
              <div>Evento</div><div>Parada</div><div>Origen</div><div>Fecha</div>
            </div>
            <ListState loading={false} error={null} empty={events.length === 0} emptyText="Sin eventos en route_events para esta ruta." />
            {events.map((ev) => (
              <div key={ev.id} className="aq-grid-row" style={{ gridTemplateColumns: '1fr .6fr .6fr .9fr' }}>
                <div>{humanEvent(ev.data.type)}</div>
                <div>{typeof ev.data.stopIndex === 'number' ? ev.data.stopIndex + 1 : '—'}</div>
                <div>{ev.data.source ?? '—'}</div>
                <div>{formatDate(ev.data.timestamp ?? ev.data.createdAt)}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}


