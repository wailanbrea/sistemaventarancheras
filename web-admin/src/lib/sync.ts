import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase'

export type SyncEntity =
  | 'clients'
  | 'products'
  | 'users'
  | 'orders'
  | 'settings'
  | 'receivables'
  | 'routes'
  | 'vendor_locations'
  | 'driver_tracking'
  | 'driver_routes'

export type SyncOperation = 'create' | 'update' | 'delete'

const SOURCE = 'web_admin'

export function getSyncDeviceId() {
  const key = 'sync_device_id'
  const existing = localStorage.getItem(key)
  if (existing) return existing
  const generated = `${SOURCE}-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`
  localStorage.setItem(key, generated)
  return generated
}

export function stampSyncMeta<T extends Record<string, unknown>>(payload: T, actor?: string) {
  const now = Date.now()
  return {
    ...payload,
    updatedAt: now,
    sync: {
      source: SOURCE,
      deviceId: getSyncDeviceId(),
      actor: actor ?? 'web-admin',
      updatedAt: now,
    },
  }
}

export async function recordSyncChange(args: {
  entity: SyncEntity
  entityId: string
  operation: SyncOperation
  actor?: string
  payload?: Record<string, unknown> | null
}) {
  const now = Date.now()
  await addDoc(collection(db, 'sync_changes'), {
    entity: args.entity,
    entityId: args.entityId,
    operation: args.operation,
    source: SOURCE,
    deviceId: getSyncDeviceId(),
    actor: args.actor ?? 'web-admin',
    changedAt: now,
    payload: args.payload ?? null,
  })
}

export async function pushSyncHeartbeat(actor?: string) {
  await setDoc(
    doc(db, 'sync_state', SOURCE),
    {
      source: SOURCE,
      deviceId: getSyncDeviceId(),
      actor: actor ?? 'web-admin',
      lastSeenAt: Date.now(),
      serverSeenAt: serverTimestamp(),
    },
    { merge: true },
  )
}

