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

const BUSINESS_TYPES = ['colmado', 'minimarket', 'almacen', 'liquor_store']
const ZONES = ['Distrito Nacional', 'Santo Domingo Este', 'Santo Domingo Norte', 'Santiago']

function pick(arr, idx) {
  return arr[idx % arr.length]
}

function buildDefaults(data, idx) {
  const baseName = data.businessName || data.name || `Cliente ${idx + 1}`
  const contact = data.contactName || data.name || `Encargado ${idx + 1}`
  const phone = data.phone || `809-555-${String(1000 + idx).padStart(4, '0')}`
  const mobile = data.mobile || `829-555-${String(2000 + idx).padStart(4, '0')}`
  const emailBase = String(baseName).toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/(^\.|\.$)/g, '')
  const email = data.email || `${emailBase || `cliente${idx + 1}`}@cliente.local`
  const rnc = data.rnc || `13${String(1000000 + idx).slice(0, 7)}`
  const zone = data.zone || pick(ZONES, idx)
  const businessType = data.businessType || pick(BUSINESS_TYPES, idx)

  const fallbackGeo = SANTO_DOMINGO_CAPITAL_GEO[idx % SANTO_DOMINGO_CAPITAL_GEO.length]
  const lat = typeof data?.geo?.lat === 'number' ? data.geo.lat : fallbackGeo.lat
  const lng = typeof data?.geo?.lng === 'number' ? data.geo.lng : fallbackGeo.lng

  return {
    uuid: data.uuid || undefined,
    name: data.name || contact,
    contactName: contact,
    businessName: data.businessName || baseName,
    rnc,
    email,
    phone,
    mobile,
    address: data.address || fallbackGeo.address,
    zone,
    businessType,
    paymentTerms: data.paymentTerms || 'credito',
    paymentMethodDefault: data.paymentMethodDefault || 'efectivo',
    creditLimit: typeof data.creditLimit === 'number' ? data.creditLimit : 8000 + idx * 1500,
    daysToPay: typeof data.daysToPay === 'number' ? data.daysToPay : 30,
    consignmentDaysDefault: typeof data.consignmentDaysDefault === 'number' ? data.consignmentDaysDefault : 10,
    balance: typeof data.balance === 'number' ? data.balance : 0,
    geo: { lat, lng },
    updatedAt: Date.now(),
  }
}

const snap = await db.collection('clients').get()
console.log(`Clientes encontrados: ${snap.size}`)
let updated = 0

for (let i = 0; i < snap.docs.length; i += 1) {
  const d = snap.docs[i]
  const current = d.data() || {}
  const next = buildDefaults(current, i)
  await d.ref.set(next, { merge: true })
  updated += 1
}

console.log(`Clientes actualizados: ${updated}`)
