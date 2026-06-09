import admin from 'firebase-admin'
import fs from 'node:fs'
import path from 'node:path'

const servicePath = path.resolve(process.cwd(), 'ventas-inventario-ranchera-firebase-adminsdk-fbsvc-139895eae4.json')
if (!fs.existsSync(servicePath)) {
  throw new Error(`No se encontró service account: ${servicePath}`)
}

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(fs.readFileSync(servicePath, 'utf8'))),
  })
}

const db = admin.firestore()

const ADMIN_UID = '6KFS2HR5ihNq3RwZOvBBGNssauy1'
const routeId = 'route-admin-central-001'
const routeName = 'Ruta 1'

const STOPS = [
  { sequence: 1, name: 'P1', address: 'Punto 1', clientId: 'fixed-p1', clientLat: 18.479616097801067, clientLng: -69.93093719203968, status: 'Completada', arrivalRadiusMeters: 60 },
  { sequence: 2, name: 'P2', address: 'Punto 2', clientId: 'fixed-p2', clientLat: 18.459240049832644, clientLng: -69.91050118923077, status: 'Pendiente', arrivalRadiusMeters: 60 },
  { sequence: 3, name: 'P3', address: 'Punto 3', clientId: 'fixed-p3', clientLat: 18.443019871955265, clientLng: -69.95841127573574, status: 'Pendiente', arrivalRadiusMeters: 60 },
]

const NOW = Date.now()

async function run() {
  const routeSnap = await db.collection('routes').get()
  const driverRoutesSnap = await db.collection('driver_routes').get()

  const batch = db.batch()

  routeSnap.docs.forEach((d) => batch.delete(d.ref))
  driverRoutesSnap.docs.forEach((d) => batch.delete(d.ref))

  batch.set(db.collection('routes').doc(routeId), {
    routeId,
    name: routeName,
    label: 'Ruta de Hoy',
    vendorUid: ADMIN_UID,
    vendorId: ADMIN_UID,
    status: 'in_progress',
    currentStopIndex: 1,
    completedStops: 1,
    totalStops: 3,
    stopsCount: 3,
    stops: STOPS,
    createdAt: NOW,
    updatedAt: NOW,
  })

  const path = STOPS.map((s) => ({ lat: s.clientLat, lng: s.clientLng }))
  batch.set(db.collection('driver_routes').doc(ADMIN_UID), {
    uid: ADMIN_UID,
    routeName,
    status: 'detenido',
    etaMin: 0,
    offRoute: false,
    deviationMeters: 0,
    nextPoint: { lat: STOPS[1].clientLat, lng: STOPS[1].clientLng },
    path,
    progressPath: [{ lat: STOPS[0].clientLat, lng: STOPS[0].clientLng }],
    remainingPath: [{ lat: STOPS[1].clientLat, lng: STOPS[1].clientLng }, { lat: STOPS[2].clientLat, lng: STOPS[2].clientLng }],
    stops: STOPS.map((s) => ({ name: s.name, lat: s.clientLat, lng: s.clientLng, status: s.status === 'Completada' ? 'completed' : 'pending' })),
    updatedAt: NOW,
  })

  batch.set(
    db.collection('vendor_locations').doc(ADMIN_UID),
    {
      uid: ADMIN_UID,
      lat: STOPS[0].clientLat,
      lng: STOPS[0].clientLng,
      routeId,
      routeName,
      routeStatus: 'in_progress',
      currentStopIndex: 1,
      updatedAt: NOW,
      formattedAddress: null,
    },
    { merge: true },
  )

  await batch.commit()
  console.log('OK: rutas limpiadas y creada Ruta 1 para Administrador General.')
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})

