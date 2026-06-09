import { collection, onSnapshot, orderBy, query, type QueryConstraint } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { db } from '../firebase'
import type { ClientDoc, DriverRouteDoc, DriverTrackingDoc, OrderDoc, ReceivableDoc, RouteDoc, UserDoc, VendorLocationDoc, VendorMapPreferenceDoc } from '../types'

type InvoiceDoc = {
  uuid?: string
  orderUuid?: string
  clientId?: string
  clientName?: string
  subtotal?: number
  tax?: number
  total?: number
  status?: string
  issuedAt?: number
  updatedAt?: number
}

type ProductDoc = {
  name?: string
  sku?: string
  stock?: number
  minStock?: number
  price?: number
  salePrice?: number
  expiryDate?: number
  category?: string
  imageUrl?: string
  createdAt?: number
  updatedAt?: number
}

export type Row<T> = { id: string; data: T }

function useCollectionRows<T>(
  path: string,
  constraints: QueryConstraint[] = [],
  options?: { filterPrivate?: boolean; sort?: (a: Row<T>, b: Row<T>) => number },
) {
  const [rows, setRows] = useState<Array<Row<T>>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const q = constraints.length > 0
      ? query(collection(db, path), ...constraints)
      : query(collection(db, path))
    const unsub = onSnapshot(
      q,
      (snap) => {
        let next = snap.docs.map((d) => ({ id: d.id, data: d.data() as T }))
        if (options?.filterPrivate !== false) {
          next = next.filter((r) => !r.id.startsWith('_'))
        }
        if (options?.sort) next.sort(options.sort)
        setRows(next)
        setLoading(false)
      },
      (e) => {
        setError(e.message)
        setLoading(false)
      },
    )
    return () => unsub()
  }, [path, constraints, options])

  return { rows, loading, error }
}

export function useOrdersRealtime() {
  const constraints = useMemo(() => [orderBy('updatedAt', 'desc')], [])
  const options = useMemo(() => ({ filterPrivate: true }), [])
  return useCollectionRows<OrderDoc>(
    'orders',
    constraints,
    options,
  )
}

export function useUsersRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<UserDoc>, b: Row<UserDoc>) => Number((b.data as any).updatedAt ?? 0) - Number((a.data as any).updatedAt ?? 0),
    }),
    [],
  )
  return useCollectionRows<UserDoc>('users', constraints, options)
}

export function useClientsRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<ClientDoc>, b: Row<ClientDoc>) => Number((b.data as any).updatedAt ?? 0) - Number((a.data as any).updatedAt ?? 0),
    }),
    [],
  )
  return useCollectionRows<ClientDoc>('clients', constraints, options)
}

export function useReceivablesRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<ReceivableDoc>, b: Row<ReceivableDoc>) => Number((b.data as any).updatedAt ?? 0) - Number((a.data as any).updatedAt ?? 0),
    }),
    [],
  )
  return useCollectionRows<ReceivableDoc>('receivables', constraints, options)
}

export function useInvoicesRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<InvoiceDoc>, b: Row<InvoiceDoc>) => Number((b.data as any).updatedAt ?? 0) - Number((a.data as any).updatedAt ?? 0),
    }),
    [],
  )
  return useCollectionRows<InvoiceDoc>('invoices', constraints, options)
}

export function useProductsRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<ProductDoc>, b: Row<ProductDoc>) => String(a.data.name ?? a.id).localeCompare(String(b.data.name ?? b.id), 'es'),
    }),
    [],
  )
  return useCollectionRows<ProductDoc>('products', constraints, options)
}

export function useRoutesRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<RouteDoc>, b: Row<RouteDoc>) => Number((b.data as any).updatedAt ?? 0) - Number((a.data as any).updatedAt ?? 0),
    }),
    [],
  )
  return useCollectionRows<RouteDoc>('routes', constraints, options)
}

export function useVendorLocationsRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<VendorLocationDoc>, b: Row<VendorLocationDoc>) => Number((b.data as any).updatedAt ?? 0) - Number((a.data as any).updatedAt ?? 0),
    }),
    [],
  )
  return useCollectionRows<VendorLocationDoc>('vendor_locations', constraints, options)
}

export function useDriverTrackingRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(
    () => ({
      filterPrivate: true,
      sort: (a: Row<DriverTrackingDoc>, b: Row<DriverTrackingDoc>) => Number((b.data as any).updatedAt ?? 0) - Number((a.data as any).updatedAt ?? 0),
    }),
    [],
  )
  return useCollectionRows<DriverTrackingDoc>('driver_tracking', constraints, options)
}

export function useDriverRoutesRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(() => ({ filterPrivate: true }), [])
  return useCollectionRows<DriverRouteDoc>('driver_routes', constraints, options)
}

export function useVendorMapPreferencesRealtime() {
  const constraints = useMemo<QueryConstraint[]>(() => [], [])
  const options = useMemo(() => ({ filterPrivate: true }), [])
  return useCollectionRows<VendorMapPreferenceDoc>('vendor_map_preferences', constraints, options)
}
