import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import admin from 'firebase-admin'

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

function normalizeStatus(total, paid, dueDate) {
  if (total <= 0) return 'issued'
  if (paid >= total) return 'paid'
  if (paid > 0) return 'partial'
  if (Number.isFinite(dueDate) && dueDate > 0 && dueDate < Date.now()) return 'overdue'
  return 'issued'
}

async function run() {
  const invoicesSnap = await db.collection('invoices').get()
  const receivablesSnap = await db.collection('receivables').get()

  const paidByOrder = new Map()
  for (const doc of receivablesSnap.docs) {
    const data = doc.data() ?? {}
    const orderUuid = String(data.orderUuid ?? '').trim()
    if (!orderUuid) continue
    const paid = Number(data.paidAmount ?? 0)
    paidByOrder.set(orderUuid, Number((paidByOrder.get(orderUuid) ?? 0) + paid))
  }

  let patched = 0
  const batchSize = 400
  let batch = db.batch()
  let ops = 0

  for (const snap of invoicesSnap.docs) {
    const data = snap.data() ?? {}
    const now = Date.now()
    const docId = snap.id
    const orderUuid = String(data.orderUuid ?? '').trim()

    const total = Number(data.total ?? 0)
    const subtotalRaw = Number(data.subtotal ?? total)
    const taxRaw = Number(data.tax ?? Math.max(0, total - subtotalRaw))

    const subtotal = Number.isFinite(subtotalRaw) ? subtotalRaw : 0
    const tax = Number.isFinite(taxRaw) ? taxRaw : 0
    const issuedAt = Number(data.issuedAt ?? data.createdAt ?? data.updatedAt ?? now)
    const updatedAt = now
    const paid = Number(paidByOrder.get(orderUuid) ?? 0)
    const status = String(data.status ?? '').trim().toLowerCase() || normalizeStatus(total, paid, Number(data.dueDate ?? 0))

    const patch = {
      uuid: String(data.uuid ?? docId),
      orderUuid,
      clientId: String(data.clientId ?? ''),
      clientName: String(data.clientName ?? 'Cliente'),
      subtotal: Number(subtotal.toFixed(2)),
      tax: Number(tax.toFixed(2)),
      total: Number(total.toFixed(2)),
      status,
      issuedAt,
      updatedAt,
    }

    batch.set(snap.ref, patch, { merge: true })
    patched += 1
    ops += 1

    if (ops >= batchSize) {
      await batch.commit()
      batch = db.batch()
      ops = 0
    }
  }

  if (ops > 0) await batch.commit()
  console.log(`Facturas normalizadas: ${patched}`)
}

run().catch((err) => {
  console.error('Error normalizando facturas:', err)
  process.exitCode = 1
})

