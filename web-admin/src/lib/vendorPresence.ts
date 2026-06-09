import { GeoPoint, type Firestore, doc, getDoc, setDoc } from 'firebase/firestore'

type ApiCredential = { provider?: string; key?: string; enabled?: boolean }
type ApiSettings = { credentials?: ApiCredential[] }

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz'

export function encodeGeohash(lat: number, lng: number, precision = 7): string {
  let idx = 0
  let bit = 0
  let evenBit = true
  let geohash = ''
  let latMin = -90
  let latMax = 90
  let lngMin = -180
  let lngMax = 180

  while (geohash.length < precision) {
    if (evenBit) {
      const mid = (lngMin + lngMax) / 2
      if (lng >= mid) {
        idx = idx * 2 + 1
        lngMin = mid
      } else {
        idx *= 2
        lngMax = mid
      }
    } else {
      const mid = (latMin + latMax) / 2
      if (lat >= mid) {
        idx = idx * 2 + 1
        latMin = mid
      } else {
        idx *= 2
        latMax = mid
      }
    }

    evenBit = !evenBit
    bit += 1
    if (bit === 5) {
      geohash += BASE32[idx]
      bit = 0
      idx = 0
    }
  }

  return geohash
}

// Convención: en web/android se usa updatedAt como número en milisegundos.
// Compat: si llega Timestamp (toMillis), se convierte a ms.
export function normalizeUpdatedAtMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const ms = Number((value as { toMillis: () => number }).toMillis?.())
    if (Number.isFinite(ms)) return ms
  }
  return 0
}

export async function resolveGoogleMapsKey(db: Firestore): Promise<string> {
  const settingsSnap = await getDoc(doc(db, 'settings', 'apis'))
  if (settingsSnap.exists()) {
    const data = settingsSnap.data() as ApiSettings
    const enabled = (data.credentials ?? [])
      .filter((c) => c.enabled && c.key?.trim())
      .filter((c) => c.provider === 'google_maps' || c.provider === 'google_routes' || c.provider === 'google_roads')
      .map((c) => c.key!.trim())
    if (enabled.length) return enabled[0]
  }

  const envPrimary = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? ''
  const envFallback = (import.meta.env.VITE_GOOGLE_MAPS_FALLBACK_API_KEY as string | undefined)?.trim() ?? ''
  return envPrimary || envFallback || ''
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  apiKey: string,
): Promise<string | null> {
  if (!apiKey) return null
  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(`${lat},${lng}`)}&language=es&region=do&key=${encodeURIComponent(apiKey)}`
  const res = await fetch(url)
  if (!res.ok) return null
  const data = (await res.json()) as { status?: string; results?: Array<{ formatted_address?: string }> }
  if (data.status !== 'OK') return null
  return data.results?.[0]?.formatted_address?.trim() || null
}

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const la1 = (a.lat * Math.PI) / 180
  const la2 = (b.lat * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(la1) * Math.cos(la2)
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

export async function writeVendorLocation(
  db: Firestore,
  payload: {
    uid: string
    lat: number
    lng: number
    updatedAt: number
    routeId?: string | null
    routeName?: string | null
    formattedAddress?: string | null
  },
) {
  const geohash = encodeGeohash(payload.lat, payload.lng, 7)
  await setDoc(
    doc(db, 'vendor_locations', payload.uid),
    {
      uid: payload.uid,
      lat: payload.lat,
      lng: payload.lng,
      updatedAt: payload.updatedAt,
      location: new GeoPoint(payload.lat, payload.lng),
      geohash,
      formattedAddress: payload.formattedAddress ?? null,
      routeId: payload.routeId ?? null,
      routeName: payload.routeName ?? null,
    },
    { merge: true },
  )
}

