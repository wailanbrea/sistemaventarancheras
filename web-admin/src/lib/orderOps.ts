import { addDoc, collection, doc, getDocs, query, serverTimestamp, updateDoc, where, type Firestore } from 'firebase/firestore'
import { nextActionsForStatus, normalizeOrderStatus, type OrderWorkflowStatus } from './orderWorkflow'
import { recordSyncChange, stampSyncMeta } from './sync'
import type { OrderDoc } from '../types'

export function getOrderTotal(order: OrderDoc) {
  if (typeof order.total === 'number') return order.total
  if (typeof (order as any).totalAmount === 'number') return (order as any).totalAmount
  const items = (order as any).items
  if (Array.isArray(items)) {
    return items.reduce((acc: number, it: any) => acc + Number(it?.subtotal ?? Number(it?.unitPrice ?? 0) * Number(it?.quantity ?? 0)), 0)
  }
  return 0
}

export async function ensureInvoiceForOrder(
  db: Firestore,
  orderDocId: string,
  order: OrderDoc,
  fallbackClientName: string,
) {
  const orderUuid = String(order.uuid ?? orderDocId)
  const invSnap = await getDocs(query(collection(db, 'invoices'), where('orderUuid', '==', orderUuid)))
  if (!invSnap.empty) {
    const d = invSnap.docs[0]
    return { created: false, invoiceUuid: String((d.data() as any).uuid ?? d.id) }
  }

  const now = Date.now()
  const total = Number(getOrderTotal(order) ?? 0)
  const invoiceUuid = `FAC-${orderUuid.slice(0, 8).toUpperCase()}`
  await addDoc(collection(db, 'invoices'), {
    uuid: invoiceUuid,
    orderUuid,
    clientId: order.clientId ?? '',
    clientName: order.clientName ?? fallbackClientName,
    subtotal: total,
    tax: 0,
    total,
    status: 'issued',
    issuedAt: now,
    updatedAt: now,
    createdAt: now,
    createdAtServer: serverTimestamp(),
  })
  return { created: true, invoiceUuid }
}

export async function ensureReceivableForOrder(
  db: Firestore,
  orderDocId: string,
  order: OrderDoc,
  invoiceUuid: string,
  fallbackClientName: string,
) {
  const orderUuid = String(order.uuid ?? orderDocId)
  const snap = await getDocs(query(collection(db, 'receivables'), where('orderUuid', '==', orderUuid)))
  if (!snap.empty) return

  const now = Date.now()
  const amount = Number(getOrderTotal(order) ?? 0)
  const paymentType = String(order.paymentType ?? 'credito').toLowerCase()
  const paidAmount = paymentType === 'contado' ? amount : 0
  const status = paymentType === 'contado' ? 'paid' : 'open'
  const dueDate = paymentType === 'contado' ? now : now + 30 * 24 * 60 * 60 * 1000

  await addDoc(collection(db, 'receivables'), {
    uuid: `CXC-${orderUuid.slice(0, 8).toUpperCase()}`,
    clientId: order.clientId ?? '',
    clientName: order.clientName ?? fallbackClientName,
    orderUuid,
    invoiceUuid,
    amount,
    paidAmount,
    status,
    dueDate,
    createdAt: now,
    updatedAt: now,
    createdAtServer: serverTimestamp(),
  })
}

export async function transitionOrderStatus(params: {
  db: Firestore
  orderDocId: string
  order: OrderDoc
  to: OrderWorkflowStatus
  actor?: string
  actorName?: string
  reason?: string | null
  source?: string
  fallbackClientName: string
}) {
  const {
    db,
    orderDocId,
    order,
    to,
    actor = 'web-admin',
    actorName = 'Admin Web',
    reason = null,
    source = 'orders_module',
    fallbackClientName,
  } = params

  const from = normalizeOrderStatus(order.status)
  if (from === to) return { from, to, changed: false as const }

  const validTargets = nextActionsForStatus(from).map((a) => a.to)
  if (!validTargets.includes(to)) {
    throw new Error(`TransiciÃ³n invÃ¡lida: ${from} -> ${to}`)
  }

  const now = Date.now()
  const patch: Record<string, unknown> = {
    status: to,
    updatedAt: now,
    updatedAtServer: serverTimestamp(),
  }
  if (to === 'in_route') patch.routeStartedAt = now
  if (to === 'delivered') patch.deliveredAt = now
  if (to === 'closed') patch.closedAt = now
  if (to === 'cancelled' || to === 'rejected' || to === 'returned') patch.statusReason = reason ?? null

  await updateDoc(doc(db, 'orders', orderDocId), stampSyncMeta(patch, actor))
  await addDoc(collection(db, 'orders', orderDocId, 'status_history'), {
    from,
    to,
    at: now,
    byName: actorName,
    reason: reason ?? null,
  })
  await recordSyncChange({
    entity: 'orders',
    entityId: orderDocId,
    operation: 'update',
    actor,
    payload: { statusFrom: from, statusTo: to, reason: reason ?? null, source },
  })

  if (to === 'invoiced') {
    const inv = await ensureInvoiceForOrder(db, orderDocId, order, fallbackClientName)
    await ensureReceivableForOrder(db, orderDocId, order, inv.invoiceUuid, fallbackClientName)
  }

  return { from, to, changed: true as const }
}


