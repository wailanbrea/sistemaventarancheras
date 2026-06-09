import fs from 'node:fs'
import path from 'node:path'
import admin from 'firebase-admin'

const root = 'C:/xampp/php/www/VentasRancheras/web-admin'
const keyPath = path.join(root, 'ventas-inventario-ranchera-firebase-adminsdk-fbsvc-139895eae4.json')
const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'))
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) })
const db = admin.firestore()

const [inv, ord] = await Promise.all([
  db.collection('invoices').get(),
  db.collection('orders').get(),
])
console.log('invoices:', inv.size)
console.log('orders:', ord.size)
