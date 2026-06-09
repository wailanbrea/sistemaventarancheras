import fs from 'node:fs'
import path from 'node:path'
import admin from 'firebase-admin'

const root = 'C:/xampp/php/www/VentasRancheras/web-admin'
const keyPath = path.join(root, 'ventas-inventario-ranchera-firebase-adminsdk-fbsvc-139895eae4.json')
if (!fs.existsSync(keyPath)) throw new Error('No se encontró service account: ' + keyPath)

const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'))
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) })
const db = admin.firestore()

const ordersSnap = await db.collection('orders').orderBy('createdAt', 'desc').limit(10).get()
const invoicesSnap = await db.collection('invoices').get()
const existingByOrder = new Set(invoicesSnap.docs.map(d => String((d.data() ?? {}).orderUuid ?? '').trim()).filter(Boolean))

let created = 0
let updated = 0
let batch = db.batch()
let ops = 0
const now = Date.now()

for (const o of ordersSnap.docs) {
  const od = o.data() ?? {}
  const orderUuid = String(od.uuid ?? o.id)
  const clientId = String(od.clientId ?? '')
  const clientName = String(od.clientName ?? 'Cliente')
  const total = Number(od.total ?? 0)
  const subtotal = Number(total.toFixed(2))
  const tax = 0
  const issuedAt = Number(od.createdAt ?? now)

  const invoiceDocId = `FAC-${orderUuid}`
  const ref = db.collection('invoices').doc(invoiceDocId)
  const payload = {
    uuid: invoiceDocId,
    orderUuid,
    clientId,
    clientName,
    subtotal,
    tax,
    total: Number(total.toFixed(2)),
    status: 'issued',
    issuedAt,
    updatedAt: now,
    templateVersion: 'a4_pro_v2',
    pdfStyle: 'ventaspro_a4',
    regeneratedAt: now,
  }

  batch.set(ref, payload, { merge: true })
  if (existingByOrder.has(orderUuid)) updated += 1
  else created += 1

  ops += 1
  if (ops >= 400) {
    await batch.commit()
    batch = db.batch()
    ops = 0
  }
}

if (ops > 0) await batch.commit()
console.log(`Facturas procesadas: ${created + updated}`)
console.log(`Creadas: ${created}`)
console.log(`Actualizadas: ${updated}`)
