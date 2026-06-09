/**
 * Asigna a los primeros 10 clientes (por id de documento) coordenadas en puntos conocidos de Santo Domingo.
 *
 * Uso (desde web-admin):
 *   node scripts/set-clients-geo-santo-domingo.mjs
 *
 * Opcional: FIREBASE_SERVICE_ACCOUNT_PATH=ruta/al.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import admin from 'firebase-admin'
import { SANTO_DOMINGO_CAPITAL_GEO } from './lib/santo-domingo-geo-points.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const root = path.resolve(__dirname, '..')
const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH ?? path.join(root, 'ventas-inventario-ranchera-firebase-adminsdk-fbsvc-139895eae4.json')

if (!fs.existsSync(keyPath)) {
  throw new Error(`No se encontro service account en: ${keyPath}`)
}

const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'))
if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) })
}
const db = admin.firestore()

const snap = await db.collection('clients').get()
const sorted = [...snap.docs].sort((a, b) => a.id.localeCompare(b.id))
const take = Math.min(10, sorted.length, SANTO_DOMINGO_CAPITAL_GEO.length)

if (take === 0) {
  console.log('No hay clientes en Firestore.')
  process.exit(0)
}

const now = Date.now()
for (let i = 0; i < take; i += 1) {
  const doc = sorted[i]
  const p = SANTO_DOMINGO_CAPITAL_GEO[i]
  await doc.ref.set(
    {
      geo: { lat: p.lat, lng: p.lng },
      address: p.address,
      zone: 'Distrito Nacional',
      updatedAt: now,
    },
    { merge: true },
  )
  console.log(`OK ${doc.id} → ${p.label} (${p.lat}, ${p.lng})`)
}

console.log(`\nActualizados ${take} clientes con ubicaciones en Santo Domingo.`)
