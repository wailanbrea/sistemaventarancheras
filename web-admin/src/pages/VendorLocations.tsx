import L from 'leaflet'
import marker2x from 'leaflet/dist/images/marker-icon-2x.png'
import marker from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { GoogleMap, Marker, useJsApiLoader } from '@react-google-maps/api'
import { useAuth } from '../auth/AuthProvider'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useClientsRealtime, useDriverRoutesRealtime, useDriverTrackingRealtime, useRoutesRealtime, useUsersRealtime, useVendorLocationsRealtime, useVendorMapPreferencesRealtime } from '../hooks/useRealtimeCollections'
import { useRealtimeDoc } from '../hooks/useRealtimeDoc'
import { formatBusinessTypeLabel, formatDate } from '../lib/format'
import { markerIcon, type MapIconKind } from '../lib/leafletMapIcons'
import { metersBetween, normalizeUpdatedAtMs, resolveGoogleMapsKey, reverseGeocode, writeVendorLocation } from '../lib/vendorPresence'
import type { ClientDoc, DriverRouteDoc, DriverTrackingDoc, VendorLocationDoc, VendorMapPreferenceDoc } from '../types'

type Row = { id: string; data: VendorLocationDoc }
type Point = { id: string; uid: string; name?: string; routeName: string; lat: number; lng: number; updatedAt?: number; iconKind?: MapIconKind; markerColor?: string }
type RoutePreset = { id: string; name: string; points: Array<{ lat: number; lng: number }> }
type RouteCoord = { lat: number; lng: number }
type ApiCredential = { id: string; name: string; provider: string; key: string; enabled: boolean }
type ApiSettings = { credentials?: ApiCredential[] }
type RoutePlanDoc = {
  routeId?: string
  name?: string
  vendorUid?: string
  vendorId?: string
  stops?: Array<{ name?: string; clientId?: string; lat?: number; lng?: number; sequence?: number }>
}
type VendorRoute = {
  vendorId: string
  vendorUid: string
  routeName: string
  color: string
  path: RouteCoord[]
  progressPath: RouteCoord[]
  remainingPath: RouteCoord[]
  nextPoint: RouteCoord | null
  etaMin: number
  deviationMeters: number
  offRoute: boolean
  status: 'en_ruta' | 'pausado' | 'detenido'
  stops?: Array<{ name: string; lat: number; lng: number; reached: boolean }>
}
type FocusStop = { lat: number; lng: number; label: string } | null
type UserLite = { uid?: string; name?: string }
type ClientGeoLite = { geo?: { lat?: number; lng?: number } }
type ClientMapEntry = { lat: number; lng: number; mapTitle: string; mapSubtitle: string }
type ClientMapMarker = { id: string; lat: number; lng: number; title: string; subtitle: string }
type GeoPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown'

function shortUid(uidOrId: string) {
  if (!uidOrId) return 'â€”'
  if (uidOrId.length <= 10) return uidOrId
  return `${uidOrId.slice(0, 6)}...${uidOrId.slice(-4)}`
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const ROUTE_COLORS = ['#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#a855f7', '#0891b2']
const DEFAULT_SIM_TICK_MS = 1800
const DEFAULT_DEVIATION_THRESHOLD_METERS = 45

function haversineMeters(a: RouteCoord, b: RouteCoord) {
  const R = 6371000
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const la1 = (a.lat * Math.PI) / 180
  const la2 = (b.lat * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(la1) * Math.cos(la2)
  const c = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
  return R * c
}

const RD_ROUTE_PRESETS: RoutePreset[] = [
  {
    id: 'sd-loop',
    name: 'Santo Domingo (Loop)',
    points: [
      { lat: 18.4861, lng: -69.9312 },
      { lat: 18.4744, lng: -69.8869 },
      { lat: 18.4683, lng: -69.9647 },
      { lat: 18.5204, lng: -69.8561 },
      { lat: 18.4861, lng: -69.9312 },
    ],
  },
  {
    id: 'cibao',
    name: 'Cibao (Santiago-Moca-La Vega)',
    points: [
      { lat: 19.4517, lng: -70.697 },
      { lat: 19.3942, lng: -70.525 },
      { lat: 19.2224, lng: -70.5297 },
      { lat: 19.3, lng: -70.62 },
      { lat: 19.4517, lng: -70.697 },
    ],
  },
  {
    id: 'este',
    name: 'Este (Boca Chica-SPM-Romana-Punta Cana)',
    points: [
      { lat: 18.4539, lng: -69.6069 },
      { lat: 18.4532, lng: -69.3086 },
      { lat: 18.4273, lng: -68.9729 },
      { lat: 18.5601, lng: -68.3725 },
      { lat: 18.4539, lng: -69.6069 },
    ],
  },
  {
    id: 'sur',
    name: 'Sur (BanÃ­-Azua-Barahona)',
    points: [
      { lat: 18.2833, lng: -70.3333 },
      { lat: 18.4532, lng: -70.7349 },
      { lat: 18.2085, lng: -71.1008 },
      { lat: 18.2833, lng: -70.3333 },
    ],
  },
]

L.Icon.Default.mergeOptions({
  iconRetinaUrl: marker2x,
  iconUrl: marker,
  shadowUrl: markerShadow,
})

function VendorMap({
  points,
  followVendorId,
  trailPath = [],
  remainingPath = [],
  stops = [],
  clientMarkers = [],
  height = 360,
  focusStop = null,
}: {
  points: Point[]
  followVendorId?: string
  trailPath?: RouteCoord[]
  remainingPath?: RouteCoord[]
  stops?: Array<{ name: string; lat: number; lng: number; reached: boolean }>
  clientMarkers?: ClientMapMarker[]
  height?: number
  focusStop?: FocusStop
}) {
  const mapRef = useRef<HTMLDivElement | null>(null)
  const instanceRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const markersRef = useRef<Record<string, L.Marker>>({})
  const trailRef = useRef<L.Polyline | null>(null)
  const remainingRef = useRef<L.Polyline | null>(null)
  const stopLayerRef = useRef<L.LayerGroup | null>(null)
  const clientLayerRef = useRef<L.LayerGroup | null>(null)
  const animRef = useRef<Record<string, number>>({})
  const didFitRef = useRef(false)

  useEffect(() => {
    if (!mapRef.current || instanceRef.current) return
    const map = L.map(mapRef.current, { zoomControl: true }).setView([18.4861, -69.9312], 12)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)
    instanceRef.current = map
    layerRef.current = L.layerGroup().addTo(map)
    trailRef.current = L.polyline([], { color: '#2563eb', weight: 5, opacity: 0.9 }).addTo(map)
    remainingRef.current = L.polyline([], { color: '#94a3b8', weight: 4, opacity: 0.75, dashArray: '10 10' }).addTo(map)
    stopLayerRef.current = L.layerGroup().addTo(map)
    clientLayerRef.current = L.layerGroup().addTo(map)

    return () => {
      map.remove()
      instanceRef.current = null
      layerRef.current = null
      trailRef.current = null
      remainingRef.current = null
      stopLayerRef.current = null
      clientLayerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = instanceRef.current
    const layer = layerRef.current
    if (!map || !layer) return

    if (!points.length) {
      Object.keys(markersRef.current).forEach((id) => {
        if (animRef.current[id]) cancelAnimationFrame(animRef.current[id])
        markersRef.current[id].remove()
        delete markersRef.current[id]
        delete animRef.current[id]
      })
      return
    }

    const activeIds = new Set(points.map((p) => p.id))
    points.forEach((p) => {
      const target = L.latLng(p.lat, p.lng)
      if (!markersRef.current[p.id]) {
        const markerItem = L.marker(target, { icon: markerIcon(p.iconKind ?? 'truck', 0, followVendorId === p.id, p.markerColor) })
        markerItem.bindPopup(`<strong>${p.name ?? p.uid}</strong><br/>UID: ${shortUid(p.uid)}<br/>Ruta: ${p.routeName}<br/>Actualizado: ${formatDate(p.updatedAt)}`)
        markerItem.bindTooltip(p.name ?? p.uid, {
          permanent: true,
          direction: 'top',
          offset: [0, -14],
          className: 'aq-driver-label',
        })
        markerItem.setZIndexOffset(followVendorId === p.id ? 2000 : 0)
        markerItem.addTo(layer)
        markersRef.current[p.id] = markerItem

        return
      }

      const marker = markersRef.current[p.id]
      marker.setPopupContent(`<strong>${p.name ?? p.uid}</strong><br/>UID: ${shortUid(p.uid)}<br/>Ruta: ${p.routeName}<br/>Actualizado: ${formatDate(p.updatedAt)}`)
      marker.setTooltipContent(p.name ?? p.uid)

      const current = marker.getLatLng()
      const startAt = performance.now()
      const duration = 2600
      const angle = Math.atan2(target.lng - current.lng, target.lat - current.lat) * (180 / Math.PI)
      marker.setIcon(markerIcon(p.iconKind ?? 'truck', angle, followVendorId === p.id, p.markerColor))
      marker.setZIndexOffset(followVendorId === p.id ? 2000 : 0)

      if (animRef.current[p.id]) cancelAnimationFrame(animRef.current[p.id])
      const step = (now: number) => {
        const t = Math.min(1, (now - startAt) / duration)
        const lat = current.lat + (target.lat - current.lat) * t
        const lng = current.lng + (target.lng - current.lng) * t
        const pos = L.latLng(lat, lng)
        marker.setLatLng(pos)
        if (t < 1) animRef.current[p.id] = requestAnimationFrame(step)
      }
      animRef.current[p.id] = requestAnimationFrame(step)
    })

    Object.keys(markersRef.current).forEach((id) => {
      if (activeIds.has(id)) return
      if (animRef.current[id]) cancelAnimationFrame(animRef.current[id])
      markersRef.current[id].remove()
      delete markersRef.current[id]
      delete animRef.current[id]
    })

    if (!didFitRef.current) {
      const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as L.LatLngTuple))
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 })
      didFitRef.current = true
    }
  }, [points, followVendorId])

  useEffect(() => {
    const map = instanceRef.current
    if (!map || !focusStop) return
    map.panTo([focusStop.lat, focusStop.lng], { animate: true, duration: 0.8 })
    map.setZoom(Math.max(map.getZoom(), 16))
  }, [focusStop?.lat, focusStop?.lng, focusStop?.label])

  useEffect(() => {
    const trail = trailRef.current
    const remaining = remainingRef.current
    if (!trail || !remaining) return

    trail.setLatLngs(trailPath.map((p) => [p.lat, p.lng] as L.LatLngTuple))
    remaining.setLatLngs(remainingPath.map((p) => [p.lat, p.lng] as L.LatLngTuple))
  }, [trailPath, remainingPath])

  useEffect(() => {
    const stopLayer = stopLayerRef.current
    if (!stopLayer) return
    stopLayer.clearLayers()
    stops.forEach((s, idx) => {
      const label = `P${idx + 1}`
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:26px;height:26px;border-radius:999px;background:${s.reached ? '#16a34a' : '#1d4ed8'};color:#fff;display:grid;place-items:center;font-size:11px;font-weight:800;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">${label}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      })
      L.marker([s.lat, s.lng], { icon, zIndexOffset: 1200 })
        .bindPopup(`<strong>${label}</strong><br/>${s.name}`)
        .addTo(stopLayer)
    })
  }, [stops])

  useEffect(() => {
    const layer = clientLayerRef.current
    if (!layer) return
    layer.clearLayers()
    clientMarkers.forEach((c) => {
      const markerItem = L.marker([c.lat, c.lng], {
        icon: markerIcon('pin', 0, false, '#15803d'),
        zIndexOffset: 400,
      })
      markerItem.bindPopup(`<strong>${escapeHtml(c.title)}</strong><br/>${escapeHtml(c.subtitle)}`)
      markerItem.bindTooltip(c.title, {
        permanent: true,
        direction: 'top',
        offset: [0, -14],
        className: 'aq-driver-label',
      })
      markerItem.addTo(layer)
    })
  }, [clientMarkers])

  useEffect(() => {
    const map = instanceRef.current
    if (!map || !followVendorId) return
    const marker = markersRef.current[followVendorId]
    if (!marker) return
    marker.setZIndexOffset(2000)
    map.panTo(marker.getLatLng(), { animate: true, duration: 1.2 })
  }, [points, followVendorId])

  return (
    <div className="aq-map-wrap" style={{ height }}>
      <div ref={mapRef} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}

function toCoords(value: unknown): RouteCoord[] {
  if (!Array.isArray(value)) return []
  return value
    .map((p) => {
      const point = p as { lat?: unknown; lng?: unknown }
      const lat = Number(point.lat)
      const lng = Number(point.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
      return { lat, lng }
    })
    .filter((p): p is RouteCoord => p !== null)
}

function toStops(value: unknown, progressPath: RouteCoord[], path: RouteCoord[], expectedCount?: number) {
  if (Array.isArray(value) && value.length) {
    return value
      .map((s, idx) => {
        const stop = s as { name?: unknown; lat?: unknown; lng?: unknown; status?: unknown }
        const lat = Number(stop.lat)
        const lng = Number(stop.lng)
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
        const reached =
          String(stop.status ?? '').toLowerCase() === 'done' ||
          String(stop.status ?? '').toLowerCase() === 'completed' ||
          String(stop.status ?? '').toLowerCase() === 'visited'
        return { name: String(stop.name ?? `P${idx + 1}`), lat, lng, reached }
      })
      .filter((s): s is { name: string; lat: number; lng: number; reached: boolean } => s !== null)
  }

  if (!path.length) return []
  const totalStops = Math.min(12, Math.max(1, expectedCount ?? Math.round(path.length / 45)))
  const step = Math.max(1, Math.floor(path.length / totalStops))
  const progressRatio = progressPath.length / Math.max(1, path.length)
  const list: Array<{ name: string; lat: number; lng: number; reached: boolean }> = []
  for (let i = 0; i < totalStops; i += 1) {
    const idx = Math.min(path.length - 1, i * step)
    const p = path[idx]
    list.push({
      name: `P${i + 1}`,
      lat: p.lat,
      lng: p.lng,
      reached: i / Math.max(1, totalStops - 1) <= progressRatio,
    })
  }
  return list
}

function toPlanStops(value: unknown, clientsGeoById: Record<string, { lat: number; lng: number }>) {
  if (!Array.isArray(value)) return []
  return value
    .map((s, idx) => {
      const stop = s as {
        name?: unknown
        lat?: unknown
        lng?: unknown
        clientLat?: unknown
        clientLng?: unknown
        clientId?: unknown
        status?: unknown
      }
      const clientId = String(stop.clientId ?? '').trim()
      const clientGeo = clientId ? clientsGeoById[clientId] : undefined
      const lat = Number(clientGeo?.lat ?? stop.lat ?? stop.clientLat)
      const lng = Number(clientGeo?.lng ?? stop.lng ?? stop.clientLng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
      const reached =
        String(stop.status ?? '').toLowerCase() === 'done' ||
        String(stop.status ?? '').toLowerCase() === 'completed' ||
        String(stop.status ?? '').toLowerCase() === 'visited' ||
        String(stop.status ?? '').toLowerCase() === 'entregada'
      return { name: String(stop.name ?? `P${idx + 1}`), lat, lng, reached }
    })
    .filter((s): s is { name: string; lat: number; lng: number; reached: boolean } => s !== null)
}

function hasDistinctStopCoords(stops: Array<{ lat: number; lng: number }>) {
  const uniq = new Set(stops.map((s) => `${s.lat.toFixed(6)},${s.lng.toFixed(6)}`))
  return uniq.size >= 2
}

function stopsSignature(stops: Array<{ lat: number; lng: number }>) {
  return stops.map((s) => `${s.lat.toFixed(6)},${s.lng.toFixed(6)}`).join('|')
}

function buildStopsFromPath(
  path: RouteCoord[],
  totalStops: number,
): Array<{ name: string; lat: number; lng: number; reached: boolean }> {
  if (!path.length || totalStops <= 0) return []
  const safeCount = Math.max(1, totalStops)
  const step = Math.max(1, Math.floor((path.length - 1) / Math.max(1, safeCount - 1)))
  const out: Array<{ name: string; lat: number; lng: number; reached: boolean }> = []
  for (let i = 0; i < safeCount; i += 1) {
    const idx = Math.min(path.length - 1, i * step)
    const p = path[idx]
    out.push({
      name: `P${i + 1}`,
      lat: p.lat,
      lng: p.lng,
      reached: false,
    })
  }
  return out
}

function buildSpreadStopsFromCenter(
  center: RouteCoord,
  totalStops: number,
): Array<{ name: string; lat: number; lng: number; reached: boolean }> {
  const count = Math.max(3, totalStops)
  // Offsets ~0.006-0.014 deg => separacion visible en ciudad (calles distintas)
  const pattern: Array<{ dLat: number; dLng: number }> = [
    { dLat: -0.0085, dLng: -0.0045 },
    { dLat: 0.0035, dLng: 0.0095 },
    { dLat: 0.0115, dLng: -0.0075 },
    { dLat: -0.0055, dLng: 0.012 },
    { dLat: 0.014, dLng: 0.004 },
  ]
  return Array.from({ length: count }).map((_, idx) => {
    const p = pattern[idx % pattern.length]
    return {
      name: `P${idx + 1}`,
      lat: Number((center.lat + p.dLat).toFixed(6)),
      lng: Number((center.lng + p.dLng).toFixed(6)),
      reached: false,
    }
  })
}

export function VendorLocationsPage() {
  const { user } = useAuth()
  const vendorLocationsRt = useVendorLocationsRealtime()
  const [usersByUid, setUsersByUid] = useState<Record<string, string>>({})
  const [trackingRows, setTrackingRows] = useState<Array<{ id: string; data: DriverTrackingDoc }>>([])
  const [routeRows, setRouteRows] = useState<Array<{ id: string; data: DriverRouteDoc }>>([])
  const [routePlanRows, setRoutePlanRows] = useState<Array<{ id: string; data: RoutePlanDoc }>>([])
  const [q, setQ] = useState('')
  const [simulating, setSimulating] = useState(false)
  const [selectedRouteId, setSelectedRouteId] = useState<string>(RD_ROUTE_PRESETS[0].id)
  const [roadPaths, setRoadPaths] = useState<Record<string, RouteCoord[]>>({})
  const [vendorRoutes, setVendorRoutes] = useState<VendorRoute[]>([])
  const [followVendorId, setFollowVendorId] = useState<string>('')
  const [focusedStop, setFocusedStop] = useState<FocusStop>(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState<string | null>(null)
  const [simulationTickMs, setSimulationTickMs] = useState(DEFAULT_SIM_TICK_MS)
  const [deviationThresholdMeters, setDeviationThresholdMeters] = useState(DEFAULT_DEVIATION_THRESHOLD_METERS)
  const [iconPrefs, setIconPrefs] = useState<Record<string, MapIconKind>>({})
  const [colorPrefs, setColorPrefs] = useState<Record<string, string>>({})
  const [clientsById, setClientsById] = useState<Record<string, ClientMapEntry>>({})

  const clientsGeoById = useMemo(() => {
    const o: Record<string, { lat: number; lng: number }> = {}
    Object.entries(clientsById).forEach(([id, v]) => {
      o[id] = { lat: v.lat, lng: v.lng }
    })
    return o
  }, [clientsById])

  const clientMarkersForMap = useMemo(
    () =>
      Object.entries(clientsById).map(([id, c]) => ({
        id,
        lat: c.lat,
        lng: c.lng,
        title: c.mapTitle,
        subtitle: c.mapSubtitle,
      })),
    [clientsById],
  )
  const [geoPermission, setGeoPermission] = useState<GeoPermissionState>('unknown')
  const [geoError, setGeoError] = useState<string | null>(null)
  const [sharingLocation, setSharingLocation] = useState(false)
  const [locationReady, setLocationReady] = useState(false)
  const [osrmPathsByVendor, setOsrmPathsByVendor] = useState<Record<string, RouteCoord[]>>({})
  const intervalRef = useRef<number | null>(null)
  const simStateRef = useRef<Record<string, { pointIdx: number }>>({})
  const movementRef = useRef<Record<string, { lat: number; lng: number; at: number }>>({})
  const resolvingStreetPathRef = useRef<Record<string, true>>({})
  const resolvingOsrmRef = useRef<Record<string, true>>({})
  const persistedRouteHashRef = useRef<Record<string, string>>({})
  const routeDoneNotifyRef = useRef<Record<string, true>>({})
  const arrivedStopNotifyRef = useRef<Record<string, true>>({})
  const geoWatchIdRef = useRef<number | null>(null)
  const geocodeStateRef = useRef<{ at: number; lat: number; lng: number; formattedAddress: string | null } | null>(null)
  const mapsKeyRef = useRef<string>('')

  const trackingRt = useDriverTrackingRealtime()
  const driverRoutesRt = useDriverRoutesRealtime()
  const routePlansRt = useRoutesRealtime()
  const usersRt = useUsersRealtime()
  const clientsRt = useClientsRealtime()
  const mapPrefsRt = useVendorMapPreferencesRealtime()
  const systemSettingsDoc = useRealtimeDoc<{ simulationTickMs?: number; routeDeviationThresholdMeters?: number }>(['settings', 'system'], {})
  const rows = useMemo<Row[]>(
    () =>
      (vendorLocationsRt.rows as Row[]).map((r) => ({
        ...r,
        data: {
          ...r.data,
          updatedAt: normalizeUpdatedAtMs(r.data.updatedAt),
        },
      })),
    [vendorLocationsRt.rows],
  )
  const loading = vendorLocationsRt.loading
  const error = vendorLocationsRt.error

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGeoPermission('unsupported')
      setGeoError('Tu navegador no soporta geolocalizaciÃ³n.')
      return
    }
    if (!('permissions' in navigator) || typeof navigator.permissions.query !== 'function') {
      setGeoPermission('prompt')
      return
    }
    let mounted = true
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((status) => {
        if (!mounted) return
        setGeoPermission(status.state as GeoPermissionState)
        status.onchange = () => setGeoPermission(status.state as GeoPermissionState)
      })
      .catch(() => setGeoPermission('prompt'))

    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    return () => {
      if (geoWatchIdRef.current !== null) navigator.geolocation.clearWatch(geoWatchIdRef.current)
      geoWatchIdRef.current = null
    }
  }, [])

  async function getMapsKeyCached() {
    if (mapsKeyRef.current) return mapsKeyRef.current
    const key = await resolveGoogleMapsKey(db)
    mapsKeyRef.current = key
    return key
  }

  function mapGeoError(err: GeolocationPositionError) {
    if (err.code === err.PERMISSION_DENIED) return 'Permiso de ubicaciÃ³n denegado. ActÃ­valo en el navegador.'
    if (err.code === err.POSITION_UNAVAILABLE) return 'No se pudo obtener tu posiciÃ³n actual.'
    if (err.code === err.TIMEOUT) return 'Tiempo de espera agotado al obtener ubicaciÃ³n.'
    return 'No se pudo obtener la ubicaciÃ³n.'
  }

  async function pushCurrentLocation(position: GeolocationPosition) {
    if (!user?.uid) return
    const lat = Number(position.coords.latitude)
    const lng = Number(position.coords.longitude)
    const updatedAt = Date.now()

    const last = geocodeStateRef.current
    let formattedAddress: string | null = last?.formattedAddress ?? null
    const moved = last ? metersBetween({ lat: last.lat, lng: last.lng }, { lat, lng }) : Number.POSITIVE_INFINITY
    const elapsed = last ? updatedAt - last.at : Number.POSITIVE_INFINITY
    const shouldResolve = moved >= 35 && elapsed >= 45_000
    if (!formattedAddress || shouldResolve) {
      try {
        const key = await getMapsKeyCached()
        if (key) {
          const resolved = await reverseGeocode(lat, lng, key)
          if (resolved) formattedAddress = resolved
        }
      } catch {
        // keep last formatted address
      }
    }
    geocodeStateRef.current = { at: updatedAt, lat, lng, formattedAddress }
    await writeVendorLocation(db, { uid: user.uid, lat, lng, updatedAt, formattedAddress })
  }

  function stopLocationShare() {
    if (geoWatchIdRef.current !== null) navigator.geolocation.clearWatch(geoWatchIdRef.current)
    geoWatchIdRef.current = null
    setSharingLocation(false)
  }

  function startLocationShare() {
    if (!('geolocation' in navigator)) {
      setGeoPermission('unsupported')
      setGeoError('Tu navegador no soporta geolocalizaciÃ³n.')
      return
    }
    if (!user?.uid) {
      setGeoError('Debes iniciar sesiÃ³n para compartir ubicaciÃ³n.')
      return
    }

    setGeoError(null)
    setSharingLocation(true)
    setLocationReady(false)

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await pushCurrentLocation(pos)
          setLocationReady(true)
          setGeoPermission('granted')
        } catch {
          setGeoError('No se pudo guardar ubicaciÃ³n en Firestore.')
          setSharingLocation(false)
          return
        }
        if (geoWatchIdRef.current !== null) navigator.geolocation.clearWatch(geoWatchIdRef.current)
        geoWatchIdRef.current = navigator.geolocation.watchPosition(
          (p) => {
            void pushCurrentLocation(p)
          },
          (err) => {
            setGeoError(mapGeoError(err))
            if (err.code === err.PERMISSION_DENIED) setGeoPermission('denied')
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 8000 },
        )
      },
      (err) => {
        setGeoError(mapGeoError(err))
        if (err.code === err.PERMISSION_DENIED) setGeoPermission('denied')
        setSharingLocation(false)
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  useEffect(() => {
    setTrackingRows(trackingRt.rows as Array<{ id: string; data: DriverTrackingDoc }>)
  }, [trackingRt.rows])

  useEffect(() => {
    setRouteRows(driverRoutesRt.rows as Array<{ id: string; data: DriverRouteDoc }>)
  }, [driverRoutesRt.rows])

  useEffect(() => {
    setRoutePlanRows(routePlansRt.rows as Array<{ id: string; data: RoutePlanDoc }>)
  }, [routePlansRt.rows])

  useEffect(() => {
    if (!systemSettingsDoc.exists) return
    const data = systemSettingsDoc.data
    const tick = Number(data.simulationTickMs ?? DEFAULT_SIM_TICK_MS)
    const dev = Number(data.routeDeviationThresholdMeters ?? DEFAULT_DEVIATION_THRESHOLD_METERS)
    if (Number.isFinite(tick) && tick >= 800) setSimulationTickMs(tick)
    if (Number.isFinite(dev) && dev >= 10) setDeviationThresholdMeters(dev)
  }, [systemSettingsDoc.exists, systemSettingsDoc.data])

  useEffect(() => {
    const next: Record<string, MapIconKind> = {}
    const colors: Record<string, string> = {}
    ;(mapPrefsRt.rows as Array<{ id: string; data: VendorMapPreferenceDoc }>).forEach((d) => {
      const icon = d.data.iconKind
      if (icon === 'truck' || icon === 'motorcycle' || icon === 'van' || icon === 'pin') next[d.id] = icon
      const color = (d.data.markerColor ?? '').trim()
      if (/^#[0-9a-fA-F]{6}$/.test(color)) colors[d.id] = color
    })
    setIconPrefs(next)
    setColorPrefs(colors)
  }, [mapPrefsRt.rows])

  useEffect(() => {
    const next: Record<string, string> = {}
    ;(usersRt.rows as Array<{ id: string; data: UserLite }>).forEach((d) => {
      const uid = String(d.data.uid ?? d.id ?? '').trim()
      const name = String(d.data.name ?? '').trim()
      if (uid) next[uid] = name || uid
    })
    setUsersByUid(next)
  }, [usersRt.rows])

  useEffect(() => {
    const next: Record<string, ClientMapEntry> = {}
    ;(clientsRt.rows as Array<{ id: string; data: ClientDoc & ClientGeoLite }>).forEach((d) => {
      const lat = Number(d.data.geo?.lat)
      const lng = Number(d.data.geo?.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
      const mapTitle = String(d.data.businessName || d.data.name || d.id).trim() || d.id
      const mapSubtitle = formatBusinessTypeLabel(d.data.businessType)
      next[d.id] = { lat, lng, mapTitle, mapSubtitle }
    })
    setClientsById(next)
  }, [clientsRt.rows])

  function resolveDriverName(uidOrId: string) {
    return usersByUid[uidOrId] || uidOrId
  }


  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return rows
    return rows.filter((r) => (r.data.uid ?? r.id).toLowerCase().includes(s) || (r.data.routeName ?? '').toLowerCase().includes(s))
  }, [rows, q])

  const points = useMemo(
    () =>
      filtered
        .filter((r) => typeof r.data.lat === 'number' && typeof r.data.lng === 'number')
        .map((r) => {
          const uid = r.data.uid ?? r.id
          return { id: r.id, uid, name: resolveDriverName(uid), routeName: r.data.routeName ?? 'Sin ruta', lat: Number(r.data.lat), lng: Number(r.data.lng), updatedAt: normalizeUpdatedAtMs(r.data.updatedAt), iconKind: iconPrefs[r.id] ?? 'truck', markerColor: colorPrefs[r.id] }
        }),
    [filtered, iconPrefs, colorPrefs, usersByUid],
  )

  const selectedRoute = useMemo(() => RD_ROUTE_PRESETS.find((r) => r.id === selectedRouteId) ?? RD_ROUTE_PRESETS[0], [selectedRouteId])
  const realTimeEnabled = trackingRows.length > 0

  const livePoints = useMemo<Point[]>(() => {
    if (!trackingRows.length) return []
    return trackingRows
      .filter((r) => Number.isFinite(Number(r.data.lat)) && Number.isFinite(Number(r.data.lng)))
      .map((r) => {
        const uid = r.data.uid ?? r.id
        const matchingRoute = routeRows.find((rr) => (rr.data.uid ?? rr.id) === uid)
        const rawRouteName = String(matchingRoute?.data.routeName ?? '').trim()
        const hasAssignedRoute = rawRouteName.length > 0
        return {
          id: r.id,
          uid,
          name: resolveDriverName(uid),
          routeName: hasAssignedRoute ? rawRouteName : 'Live',
          lat: Number(r.data.lat),
          lng: Number(r.data.lng),
          updatedAt: normalizeUpdatedAtMs(r.data.updatedAt),
          iconKind: iconPrefs[r.id] ?? 'truck',
          markerColor: colorPrefs[r.id],
        }
      })
  }, [trackingRows, routeRows, iconPrefs, colorPrefs, usersByUid])

  const liveVendorRoutes = useMemo<VendorRoute[]>(() => {
    if (!trackingRows.length) return []
    return trackingRows.map((t, idx) => {
      const vendorKey = t.data.uid ?? t.id
      const match = routeRows.find((rr) => (rr.data.uid ?? rr.id) === vendorKey)
      const assignedLoc = rows.find((r) => (r.data.uid ?? r.id) === vendorKey)
      const assignedRouteId = String(assignedLoc?.data.routeId ?? '').trim()
      const plan = routePlanRows.find((r) =>
        (assignedRouteId && (r.id === assignedRouteId || String(r.data.routeId ?? '') === assignedRouteId)) ||
        String(r.data.vendorUid ?? '') === vendorKey ||
        String(r.data.vendorId ?? '') === vendorKey,
      )
      const planStops = Array.isArray(plan?.data.stops) ? plan!.data.stops! : []
      const rawRouteName = String(match?.data.routeName ?? '').trim()
      const planName = String(plan?.data?.name ?? '').trim()
      const hasAssignedRoute = rawRouteName.length > 0 || planStops.length >= 2
      const planStopCoords = planStops
        .map((s) => {
          const stop = s as { lat?: unknown; lng?: unknown; clientLat?: unknown; clientLng?: unknown; clientId?: unknown }
          const clientId = String(stop.clientId ?? '').trim()
          const clientGeo = clientId ? clientsGeoById[clientId] : undefined
          const lat = Number(stop.lat ?? stop.clientLat ?? clientGeo?.lat)
          const lng = Number(stop.lng ?? stop.clientLng ?? clientGeo?.lng)
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
          return { lat, lng }
        })
        .filter((p): p is RouteCoord => p !== null)
      const path = toCoords(match?.data.path).length ? toCoords(match?.data.path) : planStopCoords
      const progressPath = toCoords(match?.data.progressPath)
      const remainingPath = toCoords(match?.data.remainingPath)
      const nextPointRaw = match?.data.nextPoint
      const nextPoint =
        nextPointRaw && Number.isFinite(Number(nextPointRaw.lat)) && Number.isFinite(Number(nextPointRaw.lng))
          ? { lat: Number(nextPointRaw.lat), lng: Number(nextPointRaw.lng) }
          : null
      const planStopsCount = planStops.length || undefined
      const docStops = toStops(match?.data.stops, progressPath, path, planStopsCount)
      const planStopsUi = toPlanStops(plan?.data.stops, clientsGeoById)
      const docDistinct = docStops.length > 0 && hasDistinctStopCoords(docStops)
      const planDistinct = planStopsUi.length > 0 && hasDistinctStopCoords(planStopsUi)
      const pathDistinct = path.length >= 2 && hasDistinctStopCoords(path)
      const expectedStopsCount = Math.max(planStopsUi.length, docStops.length, planStops.length, 0)
      const pathDerivedStops = pathDistinct ? buildStopsFromPath(path, expectedStopsCount || 3) : []
      const effectiveStopsBase = docDistinct
        ? docStops
        : planDistinct
          ? planStopsUi
          : pathDerivedStops.length
            ? pathDerivedStops
            : docStops
      const effectiveStops =
        effectiveStopsBase.length >= 3 && !hasDistinctStopCoords(effectiveStopsBase)
          ? buildSpreadStopsFromCenter(
              {
                lat: Number(t.data.lat ?? assignedLoc?.data.lat ?? 18.4861),
                lng: Number(t.data.lng ?? assignedLoc?.data.lng ?? -69.9312),
              },
              effectiveStopsBase.length,
            )
          : effectiveStopsBase
      return {
        vendorId: t.id,
        vendorUid: t.data.uid ?? t.id,
        routeName: hasAssignedRoute ? (rawRouteName || planName || 'Ruta activa') : 'Live',
        color: match?.data.color ?? ROUTE_COLORS[idx % ROUTE_COLORS.length],
        path,
        progressPath,
        remainingPath: remainingPath.length ? remainingPath : path,
        nextPoint,
        etaMin: Number(match?.data.etaMin ?? 0) || 0,
        deviationMeters: Number(match?.data.deviationMeters ?? 0) || 0,
        offRoute: hasAssignedRoute ? Boolean(match?.data.offRoute) : false,
        status: hasAssignedRoute
          ? ((match?.data.status as VendorRoute['status']) ?? ((t.data.status as VendorRoute['status']) ?? 'detenido'))
          : 'en_ruta',
        stops: effectiveStops,
      }
    })
  }, [trackingRows, routeRows, routePlanRows, rows, clientsGeoById])

  async function computeBestStreetPathFromStops(stops: Array<{ lat: number; lng: number }>): Promise<RouteCoord[]> {
    if (stops.length < 2) return stops
    try {
      const viaGoogle = await computeRoadPathFromWaypoints(stops)
      if (viaGoogle.length >= 2 && hasDistinctStopCoords(viaGoogle)) return viaGoogle
    } catch {
      // fallback below
    }
    try {
      const viaOsrm = await computeOsrmPathFromWaypoints(stops)
      if (viaOsrm.length >= 2 && hasDistinctStopCoords(viaOsrm)) return viaOsrm
    } catch {
      // fallback below
    }
    return buildFallbackPath(stops)
  }

  async function recalcStreetRouteForVendor(vendorUid: string, routeName: string, stops: Array<{ lat: number; lng: number; name?: string }>) {
    const waypointStops = stops.map((s) => ({ lat: s.lat, lng: s.lng }))
    if (waypointStops.length < 2 || !hasDistinctStopCoords(waypointStops)) return
    const path = await computeBestStreetPathFromStops(waypointStops)
    if (path.length < 2) return
    const hash = stopsSignature(waypointStops)
    const now = Date.now()
    await setDoc(
      doc(db, 'driver_routes', vendorUid),
      {
        uid: vendorUid,
        routeName,
        path,
        progressPath: [path[0]],
        remainingPath: path,
        nextPoint: path[1] ?? path[0],
        routeHash: hash,
        updatedAt: now,
      },
      { merge: true },
    )
    setOsrmPathsByVendor((prev) => ({ ...prev, [vendorUid]: path }))
  }

  async function focusAndEnsureStreetRoute(vendorId: string) {
    setFollowVendorId(vendorId)
    const source = realTimeEnabled ? liveVendorRoutes : vendorRoutes
    const active = source.find((v) => v.vendorId === vendorId)
    if (!active) return
    const routeStops = (active.stops ?? []).map((s) => ({ lat: s.lat, lng: s.lng, name: s.name }))
    if (routeStops.length < 2 || !hasDistinctStopCoords(routeStops)) return
    try {
      await recalcStreetRouteForVendor(active.vendorUid, active.routeName, routeStops)
    } catch {
      // keep current path if recalculation fails
    }
  }

  // Recalcula y persiste automÃ¡ticamente la ruta vial cuando cambian paradas (agregar/quitar/reordenar).
  useEffect(() => {
    const source = realTimeEnabled ? liveVendorRoutes : vendorRoutes
    const candidates = source.filter((r) => (r.stops?.length ?? 0) >= 2 && hasDistinctStopCoords(r.stops ?? []))
    if (!candidates.length) return

    ;(async () => {
      for (const r of candidates) {
        const vendorUid = r.vendorUid
        const stops = (r.stops ?? []).map((s) => ({ lat: s.lat, lng: s.lng }))
        const hash = stopsSignature(stops)
        const docRoute = routeRows.find((rr) => (rr.data.uid ?? rr.id) === vendorUid)
        const persistedHash = String((docRoute?.data as { routeHash?: unknown } | undefined)?.routeHash ?? '')
        const localHash = persistedRouteHashRef.current[vendorUid] ?? ''
        const pathInDoc = toCoords(docRoute?.data.path)
        const pathIsUseful = pathInDoc.length >= 2 && hasDistinctStopCoords(pathInDoc)
        const mustRecalc = persistedHash !== hash || localHash !== hash || !pathIsUseful
        if (!mustRecalc) continue
        if (resolvingStreetPathRef.current[vendorUid]) continue

        resolvingStreetPathRef.current[vendorUid] = true
        try {
          const streetPath = await computeBestStreetPathFromStops(stops)
          if (streetPath.length < 2) continue
          await setDoc(
            doc(db, 'driver_routes', vendorUid),
            {
              uid: vendorUid,
              routeName: r.routeName === 'Live' ? 'Ruta activa' : r.routeName,
              path: streetPath,
              remainingPath: streetPath,
              progressPath: [streetPath[0]],
              nextPoint: streetPath[1] ?? streetPath[0],
              routeHash: hash,
              updatedAt: Date.now(),
            },
            { merge: true },
          )
          persistedRouteHashRef.current[vendorUid] = hash
          setOsrmPathsByVendor((prev) => ({ ...prev, [vendorUid]: streetPath }))
        } catch {
          // keep existing path
        } finally {
          delete resolvingStreetPathRef.current[vendorUid]
        }
      }
    })()
  }, [realTimeEnabled, liveVendorRoutes, vendorRoutes, routeRows])

  async function computeRoadPathFromWaypoints(waypoints: RouteCoord[]): Promise<RouteCoord[]> {
    if (waypoints.length < 2) return waypoints
    const keyCandidates: string[] = []
    const apiSnap = await getDoc(doc(db, 'settings', 'apis'))
    if (apiSnap.exists()) {
      const apiData = apiSnap.data() as ApiSettings
      const enabledGoogleKeys = (apiData.credentials ?? [])
        .filter((c) => c.enabled && (c.provider === 'google_maps' || c.provider === 'google_routes' || c.provider === 'google_roads') && c.key?.trim())
        .map((c) => c.key.trim())
      keyCandidates.push(...enabledGoogleKeys)
    }
    const envPrimary = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? ''
    const envFallback = (import.meta.env.VITE_GOOGLE_MAPS_FALLBACK_API_KEY as string | undefined)?.trim() ?? ''
    if (envPrimary) keyCandidates.push(envPrimary)
    if (envFallback) keyCandidates.push(envFallback)
    const dedup = Array.from(new Set(keyCandidates.filter(Boolean)))
    if (!dedup.length) return waypoints

    const origin = waypoints[0]
    const destination = waypoints[waypoints.length - 1]
    const intermediates = waypoints.slice(1, -1).map((p) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } }))
    for (const key of dedup) {
      const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'routes.polyline.encodedPolyline',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
          intermediates,
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
          polylineQuality: 'HIGH_QUALITY',
          polylineEncoding: 'ENCODED_POLYLINE',
        }),
      })
      if (!response.ok) continue
      const data = (await response.json()) as { routes?: Array<{ polyline?: { encodedPolyline?: string } }> }
      const encoded = data.routes?.[0]?.polyline?.encodedPolyline
      if (!encoded) continue
      const decoded = decodePolyline(encoded)
      if (decoded.length >= 2) return decoded
    }
    return waypoints
  }

  async function computeOsrmPathFromWaypoints(waypoints: RouteCoord[]): Promise<RouteCoord[]> {
    if (waypoints.length < 2) return waypoints
    const coords = waypoints.map((p) => `${p.lng},${p.lat}`).join(';')
    const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`
    const response = await fetch(url)
    if (!response.ok) throw new Error(`OSRM ${response.status}`)
    const data = (await response.json()) as {
      routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>
    }
    const coordinates = data.routes?.[0]?.geometry?.coordinates ?? []
    const path = coordinates
      .map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) }))
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
    return path.length >= 2 ? path : waypoints
  }

  useEffect(() => {
    const candidates = liveVendorRoutes
      .filter((r) => r.routeName !== 'Live')
      .filter((r) => {
        const match = routeRows.find((rr) => (rr.data.uid ?? rr.id) === r.vendorUid)
        const hasPathInDoc = toCoords(match?.data.path).length >= 2
        const baseStops = r.stops ?? []
        const hasUsefulStops = baseStops.length >= 2 && hasDistinctStopCoords(baseStops)
        return !hasPathInDoc && hasUsefulStops
      })

    if (!candidates.length) return

    ;(async () => {
      for (const r of candidates) {
        if (resolvingStreetPathRef.current[r.vendorUid]) continue
        resolvingStreetPathRef.current[r.vendorUid] = true
        try {
          const wp = (r.stops ?? []).map((s) => ({ lat: s.lat, lng: s.lng }))
          const streetPath = await computeRoadPathFromWaypoints(wp)
          if (streetPath.length < 2) continue
          await updateDoc(doc(db, 'driver_routes', r.vendorUid), {
            path: streetPath,
            remainingPath: streetPath,
            progressPath: [streetPath[0]],
            nextPoint: streetPath[1] ?? streetPath[0],
            updatedAt: Date.now(),
          })
        } catch {
          // keep fallback path if Google API fails
        } finally {
          delete resolvingStreetPathRef.current[r.vendorUid]
        }
      }
    })()
  }, [liveVendorRoutes, routeRows])

  useEffect(() => {
    const source = realTimeEnabled ? liveVendorRoutes : vendorRoutes
    const candidates = source.filter((r) => {
      const hasUsefulStops = (r.stops?.length ?? 0) >= 2 && hasDistinctStopCoords(r.stops ?? [])
      const hasUsefulPath = r.path.length >= 2 && hasDistinctStopCoords(r.path)
      return hasUsefulStops && !hasUsefulPath
    })
    if (!candidates.length) return

    ;(async () => {
      for (const r of candidates) {
        const key = r.vendorUid
        if (osrmPathsByVendor[key]?.length) continue
        if (resolvingOsrmRef.current[key]) continue
        resolvingOsrmRef.current[key] = true
        try {
          const waypoints = (r.stops ?? []).map((s) => ({ lat: s.lat, lng: s.lng }))
          const path = await computeOsrmPathFromWaypoints(waypoints)
          if (path.length >= 2) {
            setOsrmPathsByVendor((prev) => ({ ...prev, [key]: path }))
          }
        } catch {
          // keep default fallback
        } finally {
          delete resolvingOsrmRef.current[key]
        }
      }
    })()
  }, [realTimeEnabled, liveVendorRoutes, vendorRoutes, osrmPathsByVendor])

  useEffect(() => {
    const liveByUid: Record<string, Point> = {}
    livePoints.forEach((p) => {
      liveByUid[p.uid] = p
    })
    const source = realTimeEnabled ? liveVendorRoutes : vendorRoutes
    if (!source.length) return

    ;(async () => {
      for (const r of source) {
        if (r.routeName === 'Live') continue
        const current = liveByUid[r.vendorUid] ?? points.find((p) => p.uid === r.vendorUid)
        if (!current) continue
        const stops = r.stops ?? []
        const nextIdx = stops.findIndex((s) => !s.reached)
        if (nextIdx < 0) continue
        const nextStop = stops[nextIdx]
        const distance = haversineMeters({ lat: current.lat, lng: current.lng }, { lat: nextStop.lat, lng: nextStop.lng })
        if (distance > 70) continue

        const key = `${r.vendorUid}::${nextIdx}`
        if (arrivedStopNotifyRef.current[key]) continue
        arrivedStopNotifyRef.current[key] = true

        const stopLabel = `P${nextIdx + 1}`
        const now = Date.now()
        try {
          await setDoc(
            doc(db, 'notifications', `route_arrived_${r.vendorUid}_${nextIdx + 1}`),
            {
              type: 'info',
              title: 'Parada alcanzada',
              message: `${resolveDriverName(r.vendorUid)} llegÃ³ a ${stopLabel} (${nextStop.lat.toFixed(5)}, ${nextStop.lng.toFixed(5)}).`,
              data: { sellerId: r.vendorUid, sellerName: resolveDriverName(r.vendorUid), routeName: r.routeName, stop: stopLabel },
              read: false,
              createdAt: now,
            },
            { merge: true },
          )

          const docRoute = routeRows.find((rr) => (rr.data.uid ?? rr.id) === r.vendorUid)
          const routeStops = Array.isArray(docRoute?.data.stops) ? [...(docRoute!.data.stops as Array<{ name?: string; lat?: number; lng?: number; status?: string }>)] : []
          if (routeStops[nextIdx]) {
            routeStops[nextIdx] = { ...routeStops[nextIdx], status: 'completed' }
          }
          const nextPoint = stops[nextIdx + 1] ? { lat: stops[nextIdx + 1].lat, lng: stops[nextIdx + 1].lng } : null
          await setDoc(
            doc(db, 'driver_routes', r.vendorUid),
            {
              uid: r.vendorUid,
              status: nextPoint ? 'en_ruta' : 'detenido',
              currentStopIndex: nextIdx + 1,
              nextPoint,
              stops: routeStops,
              updatedAt: now,
            },
            { merge: true },
          )

          await setDoc(
            doc(db, 'vendor_locations', r.vendorUid),
            {
              uid: r.vendorUid,
              currentStopIndex: nextIdx + 1,
              routeStatus: nextPoint ? 'in_progress' : 'completed',
              updatedAt: now,
            },
            { merge: true },
          )
        } catch {
          // ignore transient write errors
        }
      }
    })()
  }, [realTimeEnabled, liveVendorRoutes, vendorRoutes, livePoints, points, routeRows, usersByUid])

  useEffect(() => {
    const source = realTimeEnabled ? liveVendorRoutes : vendorRoutes
    if (!source.length) return
    ;(async () => {
      for (const r of source) {
        if (r.routeName === 'Live') continue
        const progress = Math.round((r.progressPath.length / Math.max(1, r.path.length)) * 100)
        const finished = progress >= 99 || r.status === 'detenido'
        if (!finished) continue
        const key = `${r.vendorUid}::${r.routeName}`
        if (routeDoneNotifyRef.current[key]) continue
        routeDoneNotifyRef.current[key] = true
        try {
          const notificationId = `route_done_${r.vendorUid}_${r.routeName.replace(/\s+/g, '_').toLowerCase()}`
          await setDoc(
            doc(db, 'notifications', notificationId),
            {
              type: 'success',
              title: 'Ruta completada',
              message: `El vendedor ${resolveDriverName(r.vendorUid)} completÃ³ ${r.routeName}.`,
              sellerName: resolveDriverName(r.vendorUid),
              data: { sellerId: r.vendorUid, sellerName: resolveDriverName(r.vendorUid), routeName: r.routeName },
              read: false,
              createdAt: Date.now(),
            },
            { merge: true },
          )
        } catch {
          // ignore notification write failures
        }
      }
    })()
  }, [realTimeEnabled, liveVendorRoutes, vendorRoutes])

  function decodePolyline(encoded: string): RouteCoord[] {
    let index = 0
    let lat = 0
    let lng = 0
    const coordinates: RouteCoord[] = []
    while (index < encoded.length) {
      let shift = 0
      let result = 0
      let byte = 0
      do {
        byte = encoded.charCodeAt(index++) - 63
        result |= (byte & 0x1f) << shift
        shift += 5
      } while (byte >= 0x20)
      const dlat = (result & 1) ? ~(result >> 1) : (result >> 1)
      lat += dlat

      shift = 0
      result = 0
      do {
        byte = encoded.charCodeAt(index++) - 63
        result |= (byte & 0x1f) << shift
        shift += 5
      } while (byte >= 0x20)
      const dlng = (result & 1) ? ~(result >> 1) : (result >> 1)
      lng += dlng

      coordinates.push({ lat: lat / 1e5, lng: lng / 1e5 })
    }
    return coordinates
  }

  function buildFallbackPath(pointsInput: RouteCoord[]): RouteCoord[] {
    const out: RouteCoord[] = []
    for (let i = 0; i < pointsInput.length - 1; i += 1) {
      const a = pointsInput[i]
      const b = pointsInput[i + 1]
      const steps = 24
      for (let s = 0; s < steps; s += 1) {
        const t = s / steps
        out.push({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t })
      }
    }
    out.push(pointsInput[pointsInput.length - 1])
    return out
  }

  async function loadRoadPath(routePreset: RoutePreset) {
    setRouteLoading(true)
    setRouteError(null)
    try {
      const keyCandidates: string[] = []
      const apiSnap = await getDoc(doc(db, 'settings', 'apis'))
      if (apiSnap.exists()) {
        const apiData = apiSnap.data() as ApiSettings
        const enabledGoogleKeys = (apiData.credentials ?? [])
          .filter((c) => c.enabled && (c.provider === 'google_maps' || c.provider === 'google_routes' || c.provider === 'google_roads') && c.key?.trim())
          .map((c) => c.key.trim())
        keyCandidates.push(...enabledGoogleKeys)
      }
      const envPrimary = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? ''
      const envFallback = (import.meta.env.VITE_GOOGLE_MAPS_FALLBACK_API_KEY as string | undefined)?.trim() ?? ''
      const envRoadsOnly = (import.meta.env.VITE_GOOGLE_ROADS_API_KEY as string | undefined)?.trim() ?? ''
      if (envPrimary) keyCandidates.push(envPrimary)
      if (envFallback) keyCandidates.push(envFallback)
      const dedup = Array.from(new Set(keyCandidates.filter(Boolean)))
      if (!dedup.length) throw new Error('Falta VITE_GOOGLE_MAPS_API_KEY')

      const origin = routePreset.points[0]
      const destination = routePreset.points[routePreset.points.length - 1]
      const intermediates = routePreset.points.slice(1, -1).map((p) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } }))

      let data: { routes?: Array<{ polyline?: { encodedPolyline?: string } }> } | null = null
      let activeKey = ''
      let lastError = ''
      for (const key of dedup) {
        const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': key,
            'X-Goog-FieldMask': 'routes.polyline.encodedPolyline',
          },
          body: JSON.stringify({
            origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
            destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
            intermediates,
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
            polylineQuality: 'HIGH_QUALITY',
            polylineEncoding: 'ENCODED_POLYLINE',
          }),
        })
        if (!response.ok) {
          lastError = `Google Routes ${response.status}: ${await response.text()}`
          continue
        }
        data = (await response.json()) as { routes?: Array<{ polyline?: { encodedPolyline?: string } }> }
        activeKey = key
        break
      }
      if (!data || !activeKey) throw new Error(lastError || 'No se pudo calcular ruta con keys configuradas')

      const encoded = data.routes?.[0]?.polyline?.encodedPolyline
      if (!encoded) throw new Error('No se recibiÃ³ polyline de Google')
      const decoded = decodePolyline(encoded)
      if (!decoded.length) throw new Error('Polyline vacÃ­a')
      // Snap to Roads for higher fidelity on visible streets.
      const sampled = decoded.filter((_, i) => i % 3 === 0)
      const pointsForSnap = sampled.length > 2 ? sampled : decoded
      const chunks: RouteCoord[][] = []
      const CHUNK_SIZE = 90 // Roads API max is 100 points/query.
      for (let i = 0; i < pointsForSnap.length; i += CHUNK_SIZE) chunks.push(pointsForSnap.slice(i, i + CHUNK_SIZE))

      let snappedPath: RouteCoord[] = []
      const roadsKeyCandidates = Array.from(new Set([envRoadsOnly, activeKey, ...dedup].filter(Boolean)))
      for (const chunk of chunks) {
        const pathParam = chunk.map((p) => `${p.lat.toFixed(7)},${p.lng.toFixed(7)}`).join('|')
        let snapOk = false
        for (const roadsKey of roadsKeyCandidates) {
          const snapRes = await fetch(`https://roads.googleapis.com/v1/snapToRoads?interpolate=true&key=${encodeURIComponent(roadsKey)}&path=${encodeURIComponent(pathParam)}`)
          if (!snapRes.ok) continue
          const snapJson = (await snapRes.json()) as { snappedPoints?: Array<{ location?: { latitude?: number; longitude?: number } }> }
          const snapChunk = (snapJson.snappedPoints ?? [])
            .map((s) => ({ lat: Number(s.location?.latitude), lng: Number(s.location?.longitude) }))
            .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
          if (!snapChunk.length) continue
          if (!snappedPath.length) snappedPath = snapChunk
          else snappedPath.push(...snapChunk.slice(1))
          snapOk = true
          break
        }
        if (!snapOk) {
          snappedPath = []
          break
        }
      }

      setRoadPaths((prev) => ({ ...prev, [routePreset.id]: snappedPath.length ? snappedPath : decoded }))
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : 'No se pudo calcular la ruta vial')
      setRoadPaths((prev) => ({ ...prev, [routePreset.id]: buildFallbackPath(routePreset.points) }))
    } finally {
      setRouteLoading(false)
    }
  }

  useEffect(() => {
    simStateRef.current = {}
    const target = selectedRoute
    if (roadPaths[target.id]?.length) return
    void loadRoadPath(target)
  }, [selectedRouteId])

  useEffect(() => {
    const missing = RD_ROUTE_PRESETS.filter((r) => !roadPaths[r.id]?.length)
    if (!missing.length) return
    ;(async () => {
      for (const r of missing) {
        await loadRoadPath(r)
      }
    })()
  }, [])

  useEffect(() => {
    if (!points.length) {
      setVendorRoutes([])
      return
    }
    const now = Date.now()
    const routes = points.map((p, idx): VendorRoute => {
      const preset = RD_ROUTE_PRESETS[idx % RD_ROUTE_PRESETS.length]
      const path = roadPaths[preset.id] ?? preset.points
      let nearestIdx = 0
      let nearestDist = Number.POSITIVE_INFINITY
      for (let i = 0; i < path.length; i += 1) {
        const d = haversineMeters({ lat: p.lat, lng: p.lng }, path[i])
        if (d < nearestDist) {
          nearestDist = d
          nearestIdx = i
        }
      }
      let remainingMeters = 0
      for (let i = nearestIdx; i < path.length - 1; i += 1) {
        remainingMeters += haversineMeters(path[i], path[i + 1])
      }

      const prev = movementRef.current[p.id]
      const updatedAt = Number(p.updatedAt ?? now)
      const dtSec = prev ? Math.max(1, (updatedAt - prev.at) / 1000) : simulationTickMs / 1000
      const movedMeters = prev ? haversineMeters({ lat: prev.lat, lng: prev.lng }, { lat: p.lat, lng: p.lng }) : 0
      const speedKmhRaw = (movedMeters / dtSec) * 3.6
      const speedKmh = Math.max(8, Math.min(60, speedKmhRaw || 18))
      const ageSec = Math.max(0, (now - updatedAt) / 1000)

      let status: VendorRoute['status'] = 'en_ruta'
      if (ageSec > 35) status = 'detenido'
      else if (movedMeters < 3) status = 'pausado'

      const etaHours = remainingMeters / 1000 / speedKmh
      const etaMin = Math.max(1, Math.round(etaHours * 60))
      const offRoute = nearestDist > deviationThresholdMeters
      const progressPath = path.slice(0, Math.max(1, nearestIdx + 1))
      const remainingPath = path.slice(Math.max(0, nearestIdx))
      const nextPoint = path[Math.min(path.length - 1, nearestIdx + 1)] ?? null

      movementRef.current[p.id] = { lat: p.lat, lng: p.lng, at: updatedAt }
      return {
        vendorId: p.id,
        vendorUid: p.uid,
        routeName: preset.name,
        color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
        path,
        progressPath,
        remainingPath,
        nextPoint,
        etaMin,
        deviationMeters: Math.round(nearestDist),
        offRoute,
        status,
        stops: toStops(undefined, progressPath, path),
      }
    })
    setVendorRoutes(routes)
    if (!followVendorId && routes.length) setFollowVendorId(routes[0].vendorId)
  }, [points, roadPaths, simulationTickMs, deviationThresholdMeters, followVendorId])

  useEffect(() => {
    if (!realTimeEnabled) return
    if (!followVendorId && liveVendorRoutes.length) setFollowVendorId(liveVendorRoutes[0].vendorId)
  }, [realTimeEnabled, liveVendorRoutes, followVendorId])

  async function simulateTick() {
    if (!vendorRoutes.length) return
    await Promise.all(
      vendorRoutes.map(async (vr, idx) => {
        const p = points.find((x) => x.id === vr.vendorId)
        if (!p) return
        const path = vr.path.length ? vr.path : selectedRoute.points
        if (path.length < 2) return
        const routeSize = path.length
        const base = (idx * 17) % routeSize
        const current = simStateRef.current[p.id] ?? { pointIdx: base }
        const next = (current.pointIdx + 1) % routeSize
        simStateRef.current[p.id] = { pointIdx: next }
        const target = path[next]

        await writeVendorLocation(db, {
          uid: p.id,
          lat: Number(target.lat.toFixed(6)),
          lng: Number(target.lng.toFixed(6)),
          routeName: vr.routeName,
          updatedAt: Date.now(),
        })
      }),
    )
  }

  function startSimulation() {
    if (intervalRef.current || points.length === 0) return
    setSimulating(true)
    intervalRef.current = window.setInterval(() => {
      void simulateTick()
    }, simulationTickMs)
  }

  function stopSimulation() {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    setSimulating(false)
  }

  useEffect(() => () => stopSimulation(), [])

  useEffect(() => {
    if (!simulating) return
    stopSimulation()
    startSimulation()
  }, [simulationTickMs])

  async function saveVendorIcon(vendorId: string, iconKind: MapIconKind) {
    await setDoc(doc(db, 'vendor_map_preferences', vendorId), { iconKind }, { merge: true })
  }

  async function saveVendorColor(vendorId: string, markerColor: string) {
    await setDoc(doc(db, 'vendor_map_preferences', vendorId), { markerColor }, { merge: true })
  }

  const pointsForMap = useMemo(() => {
    const source = realTimeEnabled ? livePoints : points
    return source
  }, [realTimeEnabled, livePoints, points])

  const activeRouteForMap = useMemo(() => {
    const base = (realTimeEnabled ? liveVendorRoutes : vendorRoutes).find((v) => v.vendorId === followVendorId) ?? null
    if (!base) return null
    const hasUsefulPath = base.path.length >= 2 && hasDistinctStopCoords(base.path)
    if (hasUsefulPath) return base
    const osrmPath = osrmPathsByVendor[base.vendorUid]
    if (!osrmPath || osrmPath.length < 2) return base
    return {
      ...base,
      path: osrmPath,
      remainingPath: osrmPath,
      progressPath: base.progressPath.length >= 2 ? base.progressPath : [osrmPath[0]],
      nextPoint: base.nextPoint ?? osrmPath[1] ?? osrmPath[0],
    }
  }, [realTimeEnabled, liveVendorRoutes, vendorRoutes, followVendorId, osrmPathsByVendor])

  return (
    <section>
      <PageHeader title="Ubicaciones de vendedores" subtitle="Vista en tiempo real y mapa operativo" />
      <div className="aq-filters">
        <input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por UID o ruta" />
      </div>

      <div className="aq-vendor-map-hero">
        <div>
          <h3>Mapa operativo</h3>
          <p>{points.length} conductores geolocalizados.</p>
          {routeLoading && <p style={{ marginTop: 6, color: '#fecaca' }}>Calculando ruta vial real con Google...</p>}
          {routeError && <p style={{ marginTop: 6, color: '#fecaca' }}>Google Routes no disponible, usando fallback: {routeError}</p>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!sharingLocation ? (
            <button className="aq-btn aq-btn-primary" onClick={startLocationShare}>
              <span className="material-symbols-outlined">my_location</span>
              Compartir mi ubicaciÃ³n
            </button>
          ) : (
            <button className="aq-btn" onClick={stopLocationShare}>
              <span className="material-symbols-outlined">location_disabled</span>
              Detener ubicaciÃ³n
            </button>
          )}
          <select
            value={selectedRouteId}
            onChange={(e) => setSelectedRouteId(e.target.value)}
            style={{ minWidth: 260, border: '1px solid #ef4444', background: '#fee2e2', color: '#991b1b', borderRadius: 10, padding: '9px 12px', fontWeight: 700 }}
          >
            {RD_ROUTE_PRESETS.map((route) => (
              <option key={route.id} value={route.id}>Ruta RD Â· {route.name}</option>
            ))}
          </select>
          {!simulating ? (
            <button className="aq-btn" onClick={startSimulation} disabled={points.length === 0 || realTimeEnabled}>
              <span className="material-symbols-outlined">play_arrow</span>
              {realTimeEnabled ? 'Tracking en vivo activo' : 'Iniciar simulaciÃ³n'}
            </button>
          ) : (
            <button className="aq-btn" onClick={stopSimulation}>
              <span className="material-symbols-outlined">stop</span>
              Detener simulaciÃ³n
            </button>
          )}
          <Link to="/vendor-locations/map" className="aq-btn aq-btn-primary">Pantalla de mapa completa</Link>
        </div>
      </div>

      {(geoPermission !== 'granted' || !locationReady) && (
        <div
          className="aq-card"
          style={{
            marginTop: 12,
            border: '1px solid #fde68a',
            background: '#fffbeb',
            padding: 16,
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#92400e', fontWeight: 800 }}>
            <span className="material-symbols-outlined">location_off</span>
            UbicaciÃ³n local no compartida
          </div>
          <p style={{ margin: 0, color: '#78350f' }}>
            Puedes usar el mapa y seguimiento igual. Activa â€œCompartir mi ubicaciÃ³nâ€ solo si quieres publicar tu posiciÃ³n del navegador.
          </p>
          {geoError && <p style={{ margin: 0, color: '#78350f', fontWeight: 600 }}>{geoError}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="aq-btn aq-btn-primary" onClick={startLocationShare}>Reintentar</button>
            <a className="aq-btn" href="https://support.google.com/chrome/answer/142065" target="_blank" rel="noreferrer">
              Ayuda permisos navegador
            </a>
          </div>
        </div>
      )}

      <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin ubicaciones." />
      {!loading && !error && pointsForMap.length > 0 && (
        <VendorMap
          points={pointsForMap}
          followVendorId={followVendorId}
          clientMarkers={clientMarkersForMap}
          trailPath={(activeRouteForMap?.progressPath?.length ?? 0) >= 2 ? (activeRouteForMap?.progressPath ?? []) : (activeRouteForMap?.path ?? [])}
          remainingPath={activeRouteForMap?.remainingPath ?? []}
          stops={activeRouteForMap?.stops ?? []}
          focusStop={focusedStop}
          height={Math.min(window.innerHeight * 0.74, 760)}
        />
      )}
      {(() => {
        const active = (realTimeEnabled ? liveVendorRoutes : vendorRoutes).find((v) => v.vendorId === followVendorId)
        if (!active) return null
        return (
          <div className="aq-panel" style={{ marginTop: 12, padding: 12, borderLeft: active.offRoute ? '4px solid #dc2626' : '4px solid #16a34a' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div><strong>Conductor:</strong> {resolveDriverName(active.vendorUid)}</div>
              <div><strong>UID:</strong> {shortUid(active.vendorUid)}</div>
              <div><strong>Ruta:</strong> {active.routeName}</div>
              <div><strong>ETA:</strong> {active.etaMin} min</div>
              <div><strong>Estado:</strong> {active.routeName === 'Live' ? 'Live' : active.status === 'en_ruta' ? 'En ruta' : active.status === 'pausado' ? 'Pausado' : 'Detenido'}</div>
              <div><strong>PrÃ³ximo punto:</strong> {active.nextPoint ? `${active.nextPoint.lat.toFixed(4)}, ${active.nextPoint.lng.toFixed(4)}` : 'N/A'}</div>
              <div><strong>DesvÃ­o:</strong> {active.deviationMeters} m</div>
              <div><strong>Recorrido:</strong> {Math.round((active.progressPath.length / Math.max(1, active.path.length)) * 100)}%</div>
              <div style={{ color: active.offRoute ? '#dc2626' : '#166534', fontWeight: 700 }}>{active.offRoute ? 'Alerta: fuera de ruta' : 'Dentro de ruta'}</div>
            </div>
            <div style={{ marginBottom: 10, display: 'flex', gap: 8 }}>
              <button
                className="aq-btn aq-btn-primary"
                onClick={async () => {
                  const routeStops = (active.stops ?? []).map((s) => ({ lat: s.lat, lng: s.lng, name: s.name }))
                  await recalcStreetRouteForVendor(active.vendorUid, active.routeName, routeStops)
                  const now = Date.now()
                  await setDoc(
                    doc(db, 'vendor_locations', active.vendorUid),
                    {
                      uid: active.vendorUid,
                      routeName: active.routeName,
                      routeStatus: 'in_progress',
                      currentStopIndex: 0,
                      updatedAt: now,
                    },
                    { merge: true },
                  )
                  await setDoc(
                    doc(db, 'driver_routes', active.vendorUid),
                    {
                      uid: active.vendorUid,
                      routeName: active.routeName,
                      status: 'en_ruta',
                      updatedAt: now,
                    },
                    { merge: true },
                  )
                  window.alert('Ruta iniciada para este conductor.')
                }}
              >
                Iniciar ruta
              </button>
              <button
                className="aq-btn"
                onClick={async () => {
                  const routeStops = (active.stops ?? []).map((s) => ({ lat: s.lat, lng: s.lng, name: s.name }))
                  await recalcStreetRouteForVendor(active.vendorUid, active.routeName, routeStops)
                  window.alert('Ruta vial recalculada por calles para este vendedor.')
                }}
              >
                Recalcular ruta vial
              </button>
            </div>
            <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 10 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Paradas de la ruta</div>
              <div style={{ display: 'grid', gap: 6 }}>
                {(active.stops ?? []).map((s, idx) => (
                  <div key={`${active.vendorId}-stop-${idx}`} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 140px', gap: 8, alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setFollowVendorId(active.vendorId)
                        setFocusedStop({ lat: s.lat, lng: s.lng, label: s.name })
                      }}
                      style={{
                        fontWeight: 700,
                        textAlign: 'left',
                        border: 0,
                        background: 'transparent',
                        color: '#1d4ed8',
                        textDecoration: 'underline',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                      title="Enfocar esta parada en el mapa"
                    >
                      {s.name}
                    </button>
                    <div style={{ color: '#475569', fontSize: 12 }}>{s.lat.toFixed(5)}, {s.lng.toFixed(5)}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: s.reached ? '#166534' : '#92400e' }}>
                      {s.reached ? 'Completada' : 'Pendiente'}
                    </div>
                  </div>
                ))}
                {(!active.stops || active.stops.length === 0) && <div style={{ color: '#64748b' }}>Sin paradas registradas para esta ruta.</div>}
              </div>
            </div>
          </div>
        )
      })()}

      <div className="aq-panel" style={{ marginTop: 12 }}>
        <div className="aq-grid-header" style={{ gridTemplateColumns: '1.2fr 1fr .8fr .7fr' }}>
          <div>Conductor</div><div>Ruta</div><div>Estado</div><div>ETA</div>
        </div>
        {(realTimeEnabled ? liveVendorRoutes : vendorRoutes).map((vr) => (
          <div
            key={`vr-${vr.vendorId}`}
            className="aq-grid-row"
            onClick={() => {
              void focusAndEnsureStreetRoute(vr.vendorId)
            }}
            style={{
              gridTemplateColumns: '1.2fr 1fr .8fr .7fr',
              cursor: 'pointer',
              background: followVendorId === vr.vendorId ? '#f0f7ff' : undefined,
            }}
          >
            <div>
              <div className="aq-strong">{resolveDriverName(vr.vendorUid)}</div>
              <div className="aq-sub">UID: {shortUid(vr.vendorUid)}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: 999, background: vr.color, display: 'inline-block' }} />
              {vr.routeName}
            </div>
            <div style={{ color: vr.offRoute ? '#dc2626' : undefined }}>
              {vr.offRoute ? 'DesvÃ­o' : vr.status === 'en_ruta' ? 'En ruta' : vr.status === 'pausado' ? 'Pausado' : 'Detenido'}
            </div>
            <div>{vr.etaMin} min</div>
          </div>
        ))}
      </div>

      <div className="aq-panel" style={{ marginTop: 12 }}>
        <div className="aq-grid-header" style={{ gridTemplateColumns: '1.2fr .8fr .8fr 1fr .9fr .8fr .9fr' }}>
          <div>Conductor</div><div>Lat</div><div>Lng</div><div>Ruta</div><div>Ãcono</div><div>Color</div><div>Actualizado</div>
        </div>
        {!loading && !error && filtered.map((r) => (
          <div key={r.id} className="aq-grid-row" style={{ gridTemplateColumns: '1.2fr .8fr .8fr 1fr .9fr .8fr .9fr' }}>
            <div>
              <button
                type="button"
                onClick={() => {
                  void focusAndEnsureStreetRoute(r.id)
                }}
                style={{ border: 0, background: 'transparent', padding: 0, margin: 0, color: '#0f172a', textDecoration: 'underline', cursor: 'pointer', fontWeight: 600 }}
                title="Ver este usuario encima en el mapa"
              >
                {resolveDriverName(r.data.uid ?? r.id)}
              </button>
              <div className="aq-sub">UID: {shortUid(r.data.uid ?? r.id)}</div>
            </div>
            <div>{typeof r.data.lat === 'number' ? r.data.lat.toFixed(6) : 'â€”'}</div>
            <div>{typeof r.data.lng === 'number' ? r.data.lng.toFixed(6) : 'â€”'}</div>
            <div>{r.data.routeName ?? 'â€”'}</div>
            <div>
              <select
                className="aq-input"
                style={{ height: 34, padding: '6px 8px' }}
                value={iconPrefs[r.id] ?? 'truck'}
                onChange={(e) => void saveVendorIcon(r.id, e.target.value as MapIconKind)}
              >
                <option value="truck">CamiÃ³n</option>
                <option value="van">Van</option>
                <option value="motorcycle">Moto</option>
                <option value="pin">Pin</option>
              </select>
            </div>
            <div>
              <input
                type="color"
                value={colorPrefs[r.id] ?? '#1f2937'}
                onChange={(e) => void saveVendorColor(r.id, e.target.value)}
                style={{ width: 42, height: 34, border: '1px solid #d1d5db', borderRadius: 8, background: 'transparent', padding: 2 }}
                title="Color del marcador"
              />
            </div>
            <div>{formatDate(r.data.updatedAt)}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function VendorLocationsMapPage() {
  const vendorLocationsRt = useVendorLocationsRealtime()
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim()
    || (import.meta.env.VITE_GOOGLE_MAPS_FALLBACK_API_KEY as string | undefined)?.trim()
    || ''
  const { isLoaded } = useJsApiLoader({ id: 'vendor-map-google-full', googleMapsApiKey: apiKey })
  const rows = useMemo<Row[]>(
    () =>
      (vendorLocationsRt.rows as Row[]).map((r) => ({
        ...r,
        data: {
          ...r.data,
          updatedAt: normalizeUpdatedAtMs(r.data.updatedAt),
        },
      })),
    [vendorLocationsRt.rows],
  )
  const loading = vendorLocationsRt.loading
  const error = vendorLocationsRt.error

  const points = useMemo(
    () =>
      rows
        .filter((r) => typeof r.data.lat === 'number' && typeof r.data.lng === 'number')
        .map((r) => ({ id: r.id, uid: r.data.uid ?? r.id, name: r.data.uid ?? r.id, routeName: r.data.routeName ?? 'Sin ruta', lat: Number(r.data.lat), lng: Number(r.data.lng), updatedAt: r.data.updatedAt, iconKind: 'truck' as MapIconKind })),
    [rows],
  )

  return (
    <section>
      <PageHeader title="Mapa de ubicaciones" subtitle="Seguimiento completo de vendedores" backTo="/vendor-locations" />
      <ListState loading={loading} error={error} empty={!loading && points.length === 0} emptyText="Sin coordenadas para mostrar." />
      {!loading && !error && points.length > 0 && !apiKey && (
        <div className="aq-panel" style={{ padding: 12 }}>Falta `VITE_GOOGLE_MAPS_API_KEY`.</div>
      )}
      {!loading && !error && points.length > 0 && apiKey && !isLoaded && (
        <div className="aq-panel" style={{ padding: 12 }}>Cargando Google Maps...</div>
      )}
      {!loading && !error && points.length > 0 && apiKey && isLoaded && (
        <div className="aq-map-wrap" style={{ height: 560 }}>
          <GoogleMap
            mapContainerStyle={{ width: '100%', height: '100%' }}
            center={{ lat: points[0].lat, lng: points[0].lng }}
            zoom={13}
            options={{ streetViewControl: false, mapTypeControl: false, fullscreenControl: false }}
          >
            {points.map((p) => (
              <Marker key={p.id} position={{ lat: p.lat, lng: p.lng }} title={`${p.name ?? p.uid} Â· ${p.routeName}`} />
            ))}
          </GoogleMap>
        </div>
      )}
    </section>
  )
}





