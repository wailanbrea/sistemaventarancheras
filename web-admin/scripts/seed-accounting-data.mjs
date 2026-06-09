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
const now = Date.now()

const clients = [
  { id: 'CLI-001', name: 'Supermercado Metro', phone: '809-555-1001', address: 'Av. Duarte 41', paymentTerms: 'credito', creditLimit: 250000, daysToPay: 30, balance: 41800 },
  { id: 'CLI-002', name: 'Farmacias Central', phone: '809-555-1002', address: 'Calle Mella 12', paymentTerms: 'credito', creditLimit: 180000, daysToPay: 21, balance: 28950 },
  { id: 'CLI-003', name: 'Distribuidora Luna', phone: '809-555-1003', address: 'Ave. Las Americas 5', paymentTerms: 'contado', creditLimit: 0, daysToPay: 0, balance: 0 },
  { id: 'CLI-004', name: 'Abasto Local', phone: '809-555-1004', address: 'Calle Restauracion 9', paymentTerms: 'credito', creditLimit: 95000, daysToPay: 15, balance: 15400 },
]

const users = [
  { uid: '6KFS2HR5ihNq3RwZOvBBGNssauy1', name: 'Administrador General', email: 'admin@bsolutions.dev', role: 'admin', active: true },
  { uid: 'z39HFBuxJeTZJL1wrR7LjqhFg4w2', name: 'Vendedor Norte', email: 'vendedor@bsolutions.dev', role: 'vendor', active: true },
  { uid: 'demo-vendor-02', name: 'Vendedor Centro', email: 'centro@bsolutions.dev', role: 'vendor', active: true },
]

const orders = [
  { id: 'ORD-7742', clientId: 'CLI-001', clientName: 'Supermercado Metro', sellerId: 'z39HFBuxJeTZJL1wrR7LjqhFg4w2', status: 'pendiente', paymentType: 'credito', total: 1240, lines: [{ productId: 'P-100', productName: 'Detergente 1L', qty: 20, price: 28, subtotal: 560 }, { productId: 'P-101', productName: 'Jabon barra', qty: 34, price: 20, subtotal: 680 }] },
  { id: 'ORD-7741', clientId: 'CLI-002', clientName: 'Farmacias Central', sellerId: 'demo-vendor-02', status: 'completado', paymentType: 'transferencia', total: 850.5, lines: [{ productId: 'P-110', productName: 'Desinfectante 500ml', qty: 15, price: 22.7, subtotal: 340.5 }, { productId: 'P-111', productName: 'Toalla multiuso', qty: 17, price: 30, subtotal: 510 }] },
  { id: 'ORD-7740', clientId: 'CLI-003', clientName: 'Distribuidora Luna', sellerId: 'z39HFBuxJeTZJL1wrR7LjqhFg4w2', status: 'en_ruta', paymentType: 'contado', total: 2100, lines: [{ productId: 'P-120', productName: 'Cloro industrial', qty: 30, price: 70, subtotal: 2100 }] },
  { id: 'ORD-7739', clientId: 'CLI-004', clientName: 'Abasto Local', sellerId: 'demo-vendor-02', status: 'completado', paymentType: 'efectivo', total: 425, lines: [{ productId: 'P-130', productName: 'Escoba plastica', qty: 25, price: 17, subtotal: 425 }] },
]

const receivables = [
  { id: 'CXC-001', clientId: 'CLI-001', clientName: 'Supermercado Metro', orderUuid: 'ORD-7742', amount: 1240, paidAmount: 500, status: 'partial', dueDate: now + 7 * 86400000 },
  { id: 'CXC-002', clientId: 'CLI-002', clientName: 'Farmacias Central', orderUuid: 'ORD-7741', amount: 850.5, paidAmount: 850.5, status: 'paid', dueDate: now - 5 * 86400000 },
  { id: 'CXC-003', clientId: 'CLI-004', clientName: 'Abasto Local', orderUuid: 'ORD-7739', amount: 425, paidAmount: 0, status: 'overdue', dueDate: now - 2 * 86400000 },
]

const routes = [
  { id: 'RUTA-01', routeId: 'RUTA-01', name: 'Ruta Norte', vendorUid: 'z39HFBuxJeTZJL1wrR7LjqhFg4w2', status: 'activa', stops: [{ clientId: 'CLI-001', sequence: 1 }, { clientId: 'CLI-003', sequence: 2 }] },
  { id: 'RUTA-02', routeId: 'RUTA-02', name: 'Ruta Centro', vendorUid: 'demo-vendor-02', status: 'activa', stops: [{ clientId: 'CLI-002', sequence: 1 }, { clientId: 'CLI-004', sequence: 2 }] },
]

const vendorLocations = [
  { id: 'z39HFBuxJeTZJL1wrR7LjqhFg4w2', uid: 'z39HFBuxJeTZJL1wrR7LjqhFg4w2', lat: 18.4861, lng: -69.9312, routeId: 'RUTA-01', routeName: 'Ruta Norte', routeStatus: 'en_ruta', currentStopIndex: 1 },
  { id: 'demo-vendor-02', uid: 'demo-vendor-02', lat: 18.4694, lng: -69.9018, routeId: 'RUTA-02', routeName: 'Ruta Centro', routeStatus: 'en_ruta', currentStopIndex: 0 },
]

const notifications = [
  { id: 'NOTIF-001', title: 'Pedido nuevo', message: 'ORD-7742 registrado por Vendedor Norte.', type: 'info', read: false },
  { id: 'NOTIF-002', title: 'Cuenta vencida', message: 'CXC-003 esta vencida y requiere gestion.', type: 'warning', read: false },
  { id: 'NOTIF-003', title: 'Cobro aplicado', message: 'Pago parcial aplicado a CXC-001.', type: 'success', read: true },
]

async function upsertCollection(items, collectionName, transform = (x) => x) {
  for (const item of items) {
    const docId = item.id ?? item.uid ?? item.routeId ?? item.email
    const ref = db.collection(collectionName).doc(docId)
    await ref.set({
      ...transform(item),
      uuid: item.id ?? docId,
      createdAt: now,
      updatedAt: now,
    }, { merge: true })
  }
}

await upsertCollection(clients, 'clients')
await upsertCollection(users, 'users')

for (let i = 0; i < orders.length; i += 1) {
  const order = orders[i]
  const ts = now - i * 27 * 60000
  await db.collection('orders').doc(order.id).set({ ...order, uuid: order.id, createdAt: ts, updatedAt: ts }, { merge: true })
}

for (const receivable of receivables) {
  const receivableRef = db.collection('receivables').doc(receivable.id)
  await receivableRef.set({ ...receivable, uuid: receivable.id, createdAt: now, updatedAt: now }, { merge: true })
}

await db.collection('receivables').doc('CXC-001').collection('payments').doc('PAY-001').set({ uuid: 'PAY-001', amount: 500, method: 'transferencia', note: 'Abono inicial', createdAt: now - 86400000, updatedAt: now - 86400000 }, { merge: true })
await db.collection('receivables').doc('CXC-002').collection('payments').doc('PAY-002').set({ uuid: 'PAY-002', amount: 850.5, method: 'efectivo', note: 'Pago total', createdAt: now - 2 * 86400000, updatedAt: now - 2 * 86400000 }, { merge: true })

await upsertCollection(routes, 'routes')
await upsertCollection(vendorLocations, 'vendor_locations')
await upsertCollection(notifications, 'notifications')

console.log('Seed contable completado en Firestore.')
