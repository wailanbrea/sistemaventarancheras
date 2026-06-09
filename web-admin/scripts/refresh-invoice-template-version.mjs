import fs from 'node:fs'
import path from 'node:path'
import admin from 'firebase-admin'

const root = 'C:/xampp/php/www/VentasRancheras/web-admin'
const keyPath = path.join(root, 'ventas-inventario-ranchera-firebase-adminsdk-fbsvc-139895eae4.json')
if (!fs.existsSync(keyPath)) throw new Error('Service account no encontrado: ' + keyPath)

const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'))
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) })
const db = admin.firestore()

const snap = await db.collection('invoices').get()
let count = 0
let batch = db.batch()
let ops = 0
const now = Date.now()

for (const d of snap.docs) {
  const data = d.data() ?? {}
  const total = Number(data.total ?? 0)
  const subtotal = Number(data.subtotal ?? total)
  const tax = Number(data.tax ?? Math.max(0, total - subtotal))
  const patch = {
    templateVersion: 'a4_pro_v2',
    pdfStyle: 'ventaspro_a4',
    regeneratedAt: now,
    subtotal: Number(subtotal.toFixed(2)),
    tax: Number(tax.toFixed(2)),
    total: Number(total.toFixed(2)),
    updatedAt: now,
  }
  batch.set(d.ref, patch, { merge: true })
  count += 1
  ops += 1
  if (ops >= 400) {
    await batch.commit()
    batch = db.batch()
    ops = 0
  }
}
if (ops > 0) await batch.commit()
console.log('Facturas actualizadas:', count)
