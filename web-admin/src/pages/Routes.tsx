import { collection, deleteDoc, doc, setDoc } from 'firebase/firestore'
import L from 'leaflet'
import marker2x from 'leaflet/dist/images/marker-icon-2x.png'
import marker from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useClientsRealtime, useRoutesRealtime, useUsersRealtime, useVendorLocationsRealtime } from '../hooks/useRealtimeCollections'
import { formatBusinessTypeLabel, formatDate } from '../lib/format'
import { markerIcon } from '../lib/leafletMapIcons'
import { writeVendorLocation } from '../lib/vendorPresence'
import type { ClientDoc, RouteDoc, UserDoc, VendorLocationDoc } from '../types'

L.Icon.Default.mergeOptions({
  iconRetinaUrl: marker2x,
  iconUrl: marker,
  shadowUrl: markerShadow,
})

type Row = { id: string; data: RouteDoc }
type VendorRow = { id: string; data: UserDoc }
type ClientRow = { id: string; data: ClientDoc }
type VendorLocationRow = { id: string; data: VendorLocationDoc }
type Coord = { lat: number; lng: number }
const FIXED_ROUTE_POINTS: Coord[] = [
  { lat: 18.479616097801067, lng: -69.93093719203968 },
  { lat: 18.459240049832644, lng: -69.91050118923077 },
  { lat: 18.443019871955265, lng: -69.95841127573574 },
]

function normalizeStatus(raw?: string) {
  const s = String(raw ?? 'pending').toLowerCase()
  if (s === 'in_progress' || s.includes('progress') || s.includes('act')) return { label: 'EN RUTA', tag: 'ok' as const }
  if (s.includes('comp') || s.includes('finish')) return { label: 'COMPLETADA', tag: 'info' as const }
  if (s.includes('pend')) return { label: 'PENDIENTE', tag: 'warn' as const }
  return { label: s.toUpperCase(), tag: 'warn' as const }
}

function haversineMeters(a: Coord, b: Coord) {
  const R = 6371000
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const la1 = (a.lat * Math.PI) / 180
  const la2 = (b.lat * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(la1) * Math.cos(la2)
  const c = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
  return R * c
}

function nearestNeighborOrder(points: Array<{ id: string; coord: Coord }>, start: Coord) {
  const pending = [...points]
  const out: Array<{ id: string; coord: Coord }> = []
  let current = start
  while (pending.length) {
    let bestIdx = 0
    let bestD = Number.POSITIVE_INFINITY
    pending.forEach((p, idx) => {
      const d = haversineMeters(current, p.coord)
      if (d < bestD) {
        bestD = d
        bestIdx = idx
      }
    })
    const [next] = pending.splice(bestIdx, 1)
    out.push(next)
    current = next.coord
  }
  return out
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function moveDraftIndex<T>(list: T[], from: number, to: number): T[] {
  if (from === to) return [...list]
  const copy = [...list]
  const [item] = copy.splice(from, 1)
  const adj = to > from ? to - 1 : to
  copy.splice(adj, 0, item)
  return copy
}

type GeoClientRow = {
  id: string
  name: string
  address: string
  lat: number
  lng: number
  mapTitle: string
  mapSubtitle: string
}

type DraftStop = { id: string; name: string; address: string; lat: number; lng: number }

type DragPayload = { source: 'pool'; clientId: string } | { source: 'route'; index: number }

function parseDragPayload(e: React.DragEvent): DragPayload | null {
  try {
    const raw = e.dataTransfer.getData('application/json')
    if (!raw) return null
    const v = JSON.parse(raw) as DragPayload
    if (v?.source === 'pool' && typeof (v as { clientId?: string }).clientId === 'string') return v
    if (v?.source === 'route' && typeof (v as { index?: number }).index === 'number') return v
    return null
  } catch {
    return null
  }
}

function RoutesClientMiniMap({
  allGeoClients,
  draftStops,
  height = 320,
}: {
  allGeoClients: GeoClientRow[]
  draftStops: DraftStop[]
  height?: number
}) {
  const mapRef = useRef<HTMLDivElement | null>(null)
  const mapInst = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    if (!mapRef.current || mapInst.current) return
    const map = L.map(mapRef.current, { zoomControl: true }).setView([18.4861, -69.9312], 11)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)
    mapInst.current = map
    layerRef.current = L.layerGroup().addTo(map)
    return () => {
      map.remove()
      mapInst.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapInst.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const draftIds = new Set(draftStops.map((s) => s.id))
    allGeoClients.forEach((c) => {
      const inRoute = draftIds.has(c.id)
      const pinColor = inRoute ? '#ea580c' : '#15803d'
      const markerItem = L.marker([c.lat, c.lng], {
        icon: markerIcon('pin', 0, false, pinColor),
        zIndexOffset: inRoute ? 800 : 400,
      })
      markerItem.bindPopup(`<strong>${escapeHtml(c.mapTitle)}</strong><br/>${escapeHtml(c.mapSubtitle)}`)
      markerItem.bindTooltip(c.mapTitle, {
        permanent: true,
        direction: 'top',
        offset: [0, -14],
        className: 'aq-driver-label',
      })
      markerItem.addTo(layer)
    })
    const pts = allGeoClients.map((c) => [c.lat, c.lng] as L.LatLngTuple)
    if (pts.length) {
      map.fitBounds(L.latLngBounds(pts), { padding: [18, 18], maxZoom: 14 })
    }
  }, [allGeoClients, draftStops])

  return <div className="aq-routes-mini-map-leaflet" ref={mapRef} style={{ width: '100%', height }} />
}

function normalizePhone(value: string) {
  return value.replace(/[^\d]/g, '')
}

async function computeOsrmPath(points: Coord[]): Promise<Coord[]> {
  if (points.length < 2) return points
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(';')
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`)
  if (!res.ok) return points
  const data = (await res.json()) as { routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }> }
  const path = (data.routes?.[0]?.geometry?.coordinates ?? [])
    .map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
  return path.length >= 2 ? path : points
}

export function RoutesPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [vendors, setVendors] = useState<VendorRow[]>([])
  const [clients, setClients] = useState<ClientRow[]>([])
  const [vendorLocations, setVendorLocations] = useState<VendorLocationRow[]>([])

  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedVendor, setSelectedVendor] = useState('')
  const [maxStops, setMaxStops] = useState(10)
  const [smartRouteName, setSmartRouteName] = useState('')
  const [savingSmartRoute, setSavingSmartRoute] = useState(false)
  const [route1Draft, setRoute1Draft] = useState<DraftStop[]>([])
  const [savingManualRoute, setSavingManualRoute] = useState(false)
  const routesRt = useRoutesRealtime()
  const usersRt = useUsersRealtime()
  const clientsRt = useClientsRealtime()
  const vendorLocationsRt = useVendorLocationsRealtime()

  const geoClientsAll = useMemo<GeoClientRow[]>(() => {
    return clients
      .map((c) => {
        const lat = Number(c.data.geo?.lat)
        const lng = Number(c.data.geo?.lng)
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
        const mapTitle = String(c.data.businessName || c.data.name || c.id).trim() || c.id
        return {
          id: c.id,
          name: String(c.data.businessName || c.data.name || c.id).trim() || c.id,
          address: c.data.address || 'Sin dirección',
          lat,
          lng,
          mapTitle,
          mapSubtitle: formatBusinessTypeLabel(c.data.businessType),
        }
      })
      .filter((x): x is GeoClientRow => x !== null)
  }, [clients])

  const poolClients = useMemo(() => {
    const inRoute = new Set(route1Draft.map((d) => d.id))
    return geoClientsAll.filter((c) => !inRoute.has(c.id))
  }, [geoClientsAll, route1Draft])

  useEffect(() => {
    setRows(routesRt.rows as Row[])
    setLoading(routesRt.loading)
    setError(routesRt.error)
  }, [routesRt.rows, routesRt.loading, routesRt.error])

  useEffect(() => {
    const list = (usersRt.rows as VendorRow[]).filter((r) => String(r.data.role ?? '').toLowerCase().includes('vendor'))
    setVendors(list)
    if (!selectedVendor && list.length) setSelectedVendor(list[0].id)
  }, [usersRt.rows, selectedVendor])

  useEffect(() => {
    setClients(clientsRt.rows as ClientRow[])
  }, [clientsRt.rows])

  useEffect(() => {
    setVendorLocations(vendorLocationsRt.rows as VendorLocationRow[])
  }, [vendorLocationsRt.rows])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return rows
    return rows.filter((r) => (r.data.name ?? '').toLowerCase().includes(s) || (r.data.vendorUid ?? '').toLowerCase().includes(s))
  }, [rows, q])

  const totals = useMemo(() => {
    const active = rows.filter((r) => {
      const s = String(r.data.status ?? '').toLowerCase()
      return s === 'in_progress' || s.includes('progress') || s.includes('act')
    }).length
    const pending = rows.filter((r) => String(r.data.status ?? '').toLowerCase().includes('pend')).length
    return { active, pending, total: rows.length }
  }, [rows])

  function sendRouteByWhatsApp(route: Row) {
    const vendor = vendors.find((v) => (v.data.uid ?? v.id) === (route.data.vendorUid ?? ''))
    const phone = normalizePhone(String((vendor?.data as { phone?: string; mobile?: string } | undefined)?.phone ?? (vendor?.data as { phone?: string; mobile?: string } | undefined)?.mobile ?? ''))
    const stops = Array.isArray(route.data.stops) ? route.data.stops.length : 0
    const msg = [
      `Ruta asignada: ${route.data.name ?? route.id}`,
      `Paradas: ${stops}`,
      `Estado: ${String(route.data.status ?? 'pendiente')}`,
      `Abrir seguimiento: ${window.location.origin}/routes/${route.id}`,
    ].join('\n')
    const encoded = encodeURIComponent(msg)
    const url = phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  async function deleteRoute(row: Row) {
    const name = row.data.name ?? row.data.label ?? row.data.routeId ?? row.id
    const ok = window.confirm(`Eliminar ruta "${name}"? Esta acción no se puede deshacer.`)
    if (!ok) return
    try {
      await deleteDoc(doc(db, 'routes', row.id))
      const vendorUid = String(row.data.vendorUid ?? '').trim()
      if (vendorUid) {
        await deleteDoc(doc(db, 'driver_routes', vendorUid)).catch(() => undefined)
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo eliminar la ruta.'
      window.alert(message)
    }
  }

  async function createSmartRoute() {
    if (!selectedVendor) {
      window.alert('Selecciona un vendedor.')
      return
    }

    const geoClients = clients
      .map((c) => {
        const lat = Number(c.data.geo?.lat)
        const lng = Number(c.data.geo?.lng)
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
        return {
          id: c.id,
          name: c.data.businessName || c.data.name || c.id,
          address: c.data.address || 'Sin dirección',
          coord: { lat, lng },
        }
      })
      .filter((x): x is { id: string; name: string; address: string; coord: Coord } => x !== null)

    if (!geoClients.length) {
      window.alert('No hay clientes con ubicación (lat/lng).')
      return
    }

    const loc = vendorLocations.find((v) => v.id === selectedVendor || v.data.uid === selectedVendor)
    const startLat = Number(loc?.data.lat)
    const startLng = Number(loc?.data.lng)
    const defaultStart: Coord = Number.isFinite(startLat) && Number.isFinite(startLng)
      ? { lat: startLat, lng: startLng }
      : geoClients[0].coord

    const take = Math.max(2, Math.min(maxStops, geoClients.length))
    // Priorizamos clientes más lejanos entre sí para forzar rutas realmente visibles en mapa.
    const candidates = [...geoClients]
      .map((g) => ({ ...g, dist: haversineMeters(defaultStart, g.coord) }))
      .sort((a, b) => b.dist - a.dist)
      .slice(0, Math.max(take, 3))
    const ordered = nearestNeighborOrder(
      candidates.map((g) => ({ id: g.id, coord: g.coord })),
      defaultStart,
    )

    const orderedClients = ordered
      .map((o) => geoClients.find((g) => g.id === o.id))
      .filter((x): x is { id: string; name: string; address: string; coord: Coord } => x !== undefined)

    const routeId = doc(collection(db, 'routes')).id
    const now = Date.now()
    const routeName = smartRouteName.trim() || `Ruta inteligente ${new Date(now).toLocaleDateString()}`
    const rawPath = [defaultStart, ...orderedClients.map((c) => c.coord)]
    const stops = orderedClients.map((c, i) => ({
      sequence: i + 1,
      clientId: c.id,
      name: c.name,
      address: c.address,
      clientLat: c.coord.lat,
      clientLng: c.coord.lng,
      status: 'Pendiente',
      arrivalRadiusMeters: 60,
    }))

    setSavingSmartRoute(true)
    try {
      const path = await computeOsrmPath(rawPath)

      await setDoc(doc(db, 'routes', routeId), {
        routeId,
        name: routeName,
        label: 'Ruta de Hoy',
        vendorUid: selectedVendor,
        vendorId: selectedVendor,
        status: 'pending',
        currentStopIndex: 0,
        completedStops: 0,
        totalStops: stops.length,
        stopsCount: stops.length,
        stops,
        createdAt: now,
        updatedAt: now,
      })

      await writeVendorLocation(db, {
        uid: selectedVendor,
        lat: defaultStart.lat,
        lng: defaultStart.lng,
        updatedAt: now,
        routeId,
        routeName,
      })
      await setDoc(
        doc(db, 'vendor_locations', selectedVendor),
        {
          routeStatus: 'assigned',
          currentStopIndex: 0,
          stopsCount: stops.length,
        },
        { merge: true },
      )

      await setDoc(
        doc(db, 'driver_routes', selectedVendor),
        {
          uid: selectedVendor,
          routeName,
          status: 'detenido',
          etaMin: 0,
          offRoute: false,
          deviationMeters: 0,
          nextPoint: path[1] ?? rawPath[1] ?? rawPath[0],
          path,
          progressPath: [path[0]],
          remainingPath: path,
          stops: stops.map((s) => ({
            name: s.name,
            lat: s.clientLat,
            lng: s.clientLng,
            status: 'pending',
          })),
          updatedAt: now,
        },
        { merge: true },
      )

      window.alert('Ruta inteligente creada y asignada.')
      setSmartRouteName('')
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo crear la ruta inteligente.'
      window.alert(message)
    } finally {
      setSavingSmartRoute(false)
    }
  }

  async function assignFixedThreePointRoute() {
    if (!selectedVendor) {
      window.alert('Selecciona un vendedor.')
      return
    }
    const now = Date.now()
    const routeId = doc(collection(db, 'routes')).id
    const routeName = 'Ruta 1'
    const loc = vendorLocations.find((v) => v.id === selectedVendor || v.data.uid === selectedVendor)
    const startLat = Number(loc?.data.lat)
    const startLng = Number(loc?.data.lng)
    const startPoint: Coord = Number.isFinite(startLat) && Number.isFinite(startLng)
      ? { lat: startLat, lng: startLng }
      : FIXED_ROUTE_POINTS[0]
    const path = await computeOsrmPath([startPoint, ...FIXED_ROUTE_POINTS])
    const stops = FIXED_ROUTE_POINTS.map((c, idx) => ({
      sequence: idx + 1,
      clientId: `fixed-p${idx + 1}`,
      name: `P${idx + 1}`,
      address: `Punto ${idx + 1}`,
      clientLat: c.lat,
      clientLng: c.lng,
      status: 'Pendiente',
      arrivalRadiusMeters: 60,
    }))

    await setDoc(doc(db, 'routes', routeId), {
      routeId,
      name: routeName,
      label: 'Ruta de Hoy',
      vendorUid: selectedVendor,
      vendorId: selectedVendor,
      status: 'pending',
      currentStopIndex: 0,
      completedStops: 0,
      totalStops: stops.length,
      stopsCount: stops.length,
      stops,
      createdAt: now,
      updatedAt: now,
    })

    await writeVendorLocation(db, {
      uid: selectedVendor,
      lat: startPoint.lat,
      lng: startPoint.lng,
      updatedAt: now,
      routeId,
      routeName,
    })

    await setDoc(
      doc(db, 'vendor_locations', selectedVendor),
      { routeStatus: 'assigned', currentStopIndex: 0, stopsCount: stops.length },
      { merge: true },
    )

    await setDoc(
      doc(db, 'driver_routes', selectedVendor),
      {
        uid: selectedVendor,
        routeName,
        status: 'detenido',
        etaMin: 0,
        offRoute: false,
        deviationMeters: 0,
        nextPoint: path[1] ?? FIXED_ROUTE_POINTS[0],
        path,
        progressPath: [path[0] ?? startPoint],
        remainingPath: path,
        stops: stops.map((s) => ({ name: s.name, lat: s.clientLat, lng: s.clientLng, status: 'pending' })),
        updatedAt: now,
      },
      { merge: true },
    )

    window.alert('Ruta 1 asignada al vendedor con inicio real + P1→P2→P3.')
  }

  function optimizeRoute1DraftByNearestFromVendor() {
    if (route1Draft.length < 2) {
      window.alert('Agrega al menos 2 clientes en Ruta 1.')
      return
    }
    const loc = vendorLocations.find((v) => v.id === selectedVendor || v.data.uid === selectedVendor)
    const startLat = Number(loc?.data.lat)
    const startLng = Number(loc?.data.lng)
    const start: Coord =
      Number.isFinite(startLat) && Number.isFinite(startLng)
        ? { lat: startLat, lng: startLng }
        : { lat: route1Draft[0].lat, lng: route1Draft[0].lng }
    const ordered = nearestNeighborOrder(
      route1Draft.map((d) => ({ id: d.id, coord: { lat: d.lat, lng: d.lng } })),
      start,
    )
    const byId = new Map(route1Draft.map((d) => [d.id, d]))
    const next: DraftStop[] = []
    ordered.forEach((o) => {
      const row = byId.get(o.id)
      if (row) next.push(row)
    })
    setRoute1Draft(next)
  }

  async function createManualRouteFromDraft() {
    if (!selectedVendor) {
      window.alert('Selecciona un vendedor.')
      return
    }
    if (route1Draft.length < 2) {
      window.alert('Arrastra al menos 2 clientes a Ruta 1 (en el orden de visita deseado).')
      return
    }

    const loc = vendorLocations.find((v) => v.id === selectedVendor || v.data.uid === selectedVendor)
    const startLat = Number(loc?.data.lat)
    const startLng = Number(loc?.data.lng)
    const defaultStart: Coord =
      Number.isFinite(startLat) && Number.isFinite(startLng)
        ? { lat: startLat, lng: startLng }
        : { lat: route1Draft[0].lat, lng: route1Draft[0].lng }

    const routeId = doc(collection(db, 'routes')).id
    const now = Date.now()
    const routeName = smartRouteName.trim() || 'Ruta 1'
    const rawPath = [defaultStart, ...route1Draft.map((c) => ({ lat: c.lat, lng: c.lng }))]
    const stops = route1Draft.map((c, i) => ({
      sequence: i + 1,
      clientId: c.id,
      name: c.name,
      address: c.address,
      clientLat: c.lat,
      clientLng: c.lng,
      status: 'Pendiente',
      arrivalRadiusMeters: 60,
    }))

    setSavingManualRoute(true)
    try {
      const path = await computeOsrmPath(rawPath)

      await setDoc(doc(db, 'routes', routeId), {
        routeId,
        name: routeName,
        label: 'Ruta de Hoy',
        vendorUid: selectedVendor,
        vendorId: selectedVendor,
        status: 'pending',
        currentStopIndex: 0,
        completedStops: 0,
        totalStops: stops.length,
        stopsCount: stops.length,
        stops,
        createdAt: now,
        updatedAt: now,
      })

      await writeVendorLocation(db, {
        uid: selectedVendor,
        lat: defaultStart.lat,
        lng: defaultStart.lng,
        updatedAt: now,
        routeId,
        routeName,
      })
      await setDoc(
        doc(db, 'vendor_locations', selectedVendor),
        {
          routeStatus: 'assigned',
          currentStopIndex: 0,
          stopsCount: stops.length,
        },
        { merge: true },
      )

      await setDoc(
        doc(db, 'driver_routes', selectedVendor),
        {
          uid: selectedVendor,
          routeName,
          status: 'detenido',
          etaMin: 0,
          offRoute: false,
          deviationMeters: 0,
          nextPoint: path[1] ?? rawPath[1] ?? rawPath[0],
          path,
          progressPath: [path[0]],
          remainingPath: path,
          stops: stops.map((s) => ({
            name: s.name,
            lat: s.clientLat,
            lng: s.clientLng,
            status: 'pending',
          })),
          updatedAt: now,
        },
        { merge: true },
      )

      window.alert(
        'Ruta guardada. El recorrido en calle arranca desde la ubicación del vendedor y sigue las paradas en el orden de la lista. Usa “Ordenar por cercanía” si quieres que el orden se recalcule siempre desde el cliente más cercano al vendedor.',
      )
      setRoute1Draft([])
      setSmartRouteName('')
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo crear la ruta.'
      window.alert(message)
    } finally {
      setSavingManualRoute(false)
    }
  }

  return (
    <section>
      <PageHeader title="Control de Rutas" subtitle="Gestión y monitoreo de la logística de ventas en tiempo real." />
      <div className="aq-filters"><input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o vendedor" /></div>

      <div className="aq-panel" style={{ marginBottom: 12 }}>
        <div className="aq-grid-header" style={{ gridTemplateColumns: '1fr 1fr .7fr .8fr' }}>
          <div>Vendedor</div>
          <div>Nombre ruta</div>
          <div>Paradas</div>
          <div>Acción</div>
        </div>
        <div className="aq-grid-row" style={{ gridTemplateColumns: '1fr 1fr .7fr .8fr' }}>
          <div>
            <select className="aq-input" value={selectedVendor} onChange={(e) => setSelectedVendor(e.target.value)}>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>{v.data.name ?? v.data.email ?? v.id}</option>
              ))}
            </select>
          </div>
          <div>
            <input
              className="aq-input"
              value={smartRouteName}
              onChange={(e) => setSmartRouteName(e.target.value)}
              placeholder="Ruta inteligente vendedor norte"
            />
          </div>
          <div>
            <input
              className="aq-input"
              type="number"
              min={2}
              max={50}
              value={maxStops}
              onChange={(e) => setMaxStops(Number(e.target.value) || 10)}
            />
          </div>
          <div>
            <button className="aq-btn aq-btn-primary" disabled={savingSmartRoute} onClick={() => void createSmartRoute()}>
              {savingSmartRoute ? 'Creando...' : 'Generar inteligente'}
            </button>
          </div>
        </div>
        <div className="aq-grid-row" style={{ marginTop: 8 }}>
          <button className="aq-btn" onClick={() => void assignFixedThreePointRoute()}>
            Asignar ruta fija P1→P2→P3
          </button>
        </div>
      </div>

      <div className="aq-panel aq-route-manual-panel" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: '0 0 6px' }}>Crear rutas · Ruta 1</h3>
        <p style={{ margin: '0 0 12px', color: '#64748b', fontSize: 14, lineHeight: 1.45 }}>
          Mapa compacto (como en Ubicaciones) con nombre y tipo de negocio. Arrastra clientes a “Ruta 1”; cada nuevo cliente puede soltarse entre filas para quedar primero, segundo, etc. El trazado OSRM usa la posición del vendedor como inicio y recorre las paradas en ese orden. Opcional: reordenar por cercanía desde el vendedor (vecino más cercano) antes de guardar.
        </p>
        <div className="aq-route-builder">
          <div className="aq-route-builder__map">
            {geoClientsAll.length === 0 ? (
              <div style={{ padding: 20, background: '#f1f5f9', borderRadius: 12, minHeight: 200, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#64748b' }}>
                No hay clientes con coordenadas guardadas.
              </div>
            ) : (
                  <RoutesClientMiniMap allGeoClients={geoClientsAll} draftStops={route1Draft} height={380} />
            )}
          </div>
          <div className="aq-route-builder__columns">
            <div className="aq-route-builder__col">
              <div className="aq-route-builder__col-title">Clientes disponibles</div>
              <div className="aq-route-pool">
                {poolClients.map((c) => (
                  <div
                    key={c.id}
                    className="aq-route-pool-item"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/json', JSON.stringify({ source: 'pool', clientId: c.id }))
                      e.dataTransfer.effectAllowed = 'copyMove'
                    }}
                  >
                    <strong>{c.mapTitle}</strong>
                    <span className="aq-route-pool-item__meta">{c.mapSubtitle}</span>
                  </div>
                ))}
                {poolClients.length === 0 && <div className="aq-route-empty-hint">Todos están en Ruta 1 o sin coordenadas.</div>}
              </div>
            </div>
            <div className="aq-route-builder__col">
              <div className="aq-route-builder__col-title">Ruta 1 (orden de visita)</div>
              <div
                className="aq-route-drop-zone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const p = parseDragPayload(e)
                  if (!p || p.source !== 'pool') return
                  const c = geoClientsAll.find((x) => x.id === p.clientId)
                  if (!c) return
                  setRoute1Draft((prev) => {
                    if (prev.some((d) => d.id === c.id)) return prev
                    return [...prev, { id: c.id, name: c.name, address: c.address, lat: c.lat, lng: c.lng }]
                  })
                }}
              >
                {route1Draft.length === 0 && <div className="aq-route-drop-hint">Suelta aquí para agregar al final, o sobre una fila para insertar.</div>}
                {route1Draft.map((s, i) => (
                  <div
                    key={s.id}
                    className="aq-route-draft-row"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/json', JSON.stringify({ source: 'route', index: i }))
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      const p = parseDragPayload(e)
                      if (!p) return
                      if (p.source === 'pool') {
                        const c = geoClientsAll.find((x) => x.id === p.clientId)
                        if (!c) return
                        setRoute1Draft((prev) => {
                          if (prev.some((d) => d.id === c.id)) return prev
                          const next = [...prev]
                          next.splice(i, 0, { id: c.id, name: c.name, address: c.address, lat: c.lat, lng: c.lng })
                          return next
                        })
                        return
                      }
                      if (p.source === 'route') {
                        setRoute1Draft((prev) => moveDraftIndex(prev, p.index, i))
                      }
                    }}
                  >
                    <span className="aq-route-draft-seq">{i + 1}</span>
                    <div className="aq-route-draft-body">
                      <strong>{s.name}</strong>
                      <span className="aq-route-pool-item__meta">{s.address}</span>
                    </div>
                    <button
                      type="button"
                      className="aq-route-remove"
                      title="Quitar de la ruta"
                      onClick={() => setRoute1Draft((prev) => prev.filter((x) => x.id !== s.id))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <div className="aq-route-manual-actions">
                <button type="button" className="aq-btn" onClick={() => setRoute1Draft([])} disabled={route1Draft.length === 0}>
                  Vaciar Ruta 1
                </button>
                <button type="button" className="aq-btn" onClick={optimizeRoute1DraftByNearestFromVendor} disabled={route1Draft.length < 2}>
                  Ordenar por cercanía (vendedor)
                </button>
                <button
                  type="button"
                  className="aq-btn aq-btn-primary"
                  disabled={savingManualRoute || route1Draft.length < 2}
                  onClick={() => void createManualRouteFromDraft()}
                >
                  {savingManualRoute ? 'Guardando...' : 'Guardar Ruta 1'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="aq-routes-grid">
        <div className="aq-routes-kpi">
          <h4>Rendimiento Semanal</h4>
          <strong>{totals.total}</strong>
          <p>Rutas registradas</p>
          <div className="aq-routes-mini">
            <span>Activas: {totals.active}</span>
            <span>Pendientes: {totals.pending}</span>
          </div>
        </div>

        <div className="aq-routes-map-snapshot aq-routes-map-snapshot--summary">
          <div className="aq-routes-map-overlay">
            <span>Clientes</span>
            <h3>{geoClientsAll.length} con mapa</h3>
            <p>Arriba puedes armar Ruta 1 arrastrando clientes. En Ubicaciones ves vendedores y clientes en el mapa grande.</p>
          </div>
        </div>
      </div>

      <div className="aq-routes-cards">
        <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin rutas." />
        {!loading && !error && filtered.map((r) => {
          const status = normalizeStatus(r.data.status)
          const stops = Array.isArray(r.data.stops) ? r.data.stops.length : 0
          return (
            <article key={r.id} className="aq-route-card">
              <div className="aq-route-card-top"><span className={`aq-status ${status.tag}`}>{status.label}</span></div>
              <h3>{r.data.name ?? r.data.label ?? 'Ruta sin nombre'}</h3>
              <p>{r.data.routeId ?? r.id}</p>
              <div className="aq-route-card-meta">
                <div><strong>Vendedor</strong><span>{r.data.vendorUid ?? '—'}</span></div>
                <div><strong>Paradas</strong><span>{stops}</span></div>
                <div><strong>Actualizado</strong><span>{formatDate(r.data.updatedAt)}</span></div>
              </div>
              <div className="aq-route-card-actions">
                <Link to={`/routes/${r.id}`} className="aq-btn">Detalles</Link>
                <Link to={`/routes/${r.id}`} className="aq-btn aq-btn-primary">Seguimiento</Link>
                <button type="button" className="aq-btn" onClick={() => sendRouteByWhatsApp(r)}>
                  WhatsApp
                </button>
                <button
                  type="button"
                  className="aq-btn"
                  title="Eliminar ruta"
                  aria-label="Eliminar ruta"
                  onClick={() => void deleteRoute(r)}
                  style={{ minWidth: 36, width: 36, padding: 0, color: '#b91c1c', borderColor: '#fecaca' }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18, lineHeight: 1 }}>close</span>
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
