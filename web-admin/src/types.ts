export type Role = 'admin' | 'vendor'

export type OrderLineDoc = {
  productId?: string
  productName?: string
  qty?: number
  quantity?: number
  price?: number
  subtotal?: number
}

export type PaymentDoc = {
  uuid?: string
  amount?: number
  method?: string
  createdAt?: number
  note?: string
}

export type ClientDoc = {
  uuid?: string
  name?: string
  contactName?: string
  businessName?: string
  createdBy?: string
  createdByName?: string
  rnc?: string
  email?: string
  phone?: string
  mobile?: string
  address?: string
  zone?: string
  businessType?: 'colmado' | 'minimarket' | 'almacen' | 'liquor_store' | 'otro' | string
  paymentMethodDefault?: 'efectivo' | 'transferencia' | 'credito' | string
  consignmentDaysDefault?: number | null
  paymentTerms?: string
  creditLimit?: number | null
  daysToPay?: number | null
  balance?: number
  geo?: {
    lat?: number
    lng?: number
  }
  createdAt?: number
  updatedAt?: number
}

export type OrderDoc = {
  uuid?: string
  clientId?: string
  clientName?: string
  sellerId?: string
  status?: string
  observation?: string | null
  paymentType?: string
  total?: number
  lines?: OrderLineDoc[]
  createdAt?: number
  updatedAt?: number
}

export type ReceivableDoc = {
  uuid?: string
  clientId?: string
  clientName?: string
  clientLocalId?: number
  orderUuid?: string
  amount?: number
  paidAmount?: number
  status?: 'open' | 'partial' | 'paid' | 'overdue' | string
  dueDate?: number | null
  createdAt?: number
  updatedAt?: number
}

export type VendorLocationDoc = {
  uid?: string
  lat?: number
  lng?: number
  updatedAt?: number
  location?: {
    latitude?: number
    longitude?: number
  }
  geohash?: string
  formattedAddress?: string | null
  routeId?: string | null
  routeName?: string | null
  routeStatus?: string | null
  currentStopIndex?: number | null
}

export type RouteDoc = {
  routeId?: string
  name?: string
  label?: string
  vendorUid?: string
  status?: string
  stops?: unknown[]
  createdAt?: number
  updatedAt?: number
}

export type RouteEventType =
  | 'route_started'
  | 'arrived_stop'
  | 'left_stop'
  | 'delivered_stop'
  | 'route_paused'
  | 'route_resumed'
  | 'route_finished'
  | string

export type RouteEventDoc = {
  routeId?: string
  vendorUid?: string
  stopIndex?: number | null
  type?: RouteEventType
  source?: string
  timestamp?: number
  createdAt?: number
}

export type UserDoc = {
  uid?: string
  name?: string
  email?: string
  role?: Role | string
  active?: boolean
  createdAt?: number
  updatedAt?: number
}

export type DriverTrackingDoc = {
  uid?: string
  lat?: number
  lng?: number
  updatedAt?: number
  heading?: number
  speedKmh?: number
  status?: 'en_ruta' | 'pausado' | 'detenido' | string
}

export type DriverRouteDoc = {
  uid?: string
  routeName?: string
  color?: string
  etaMin?: number
  status?: 'en_ruta' | 'pausado' | 'detenido' | string
  deviationMeters?: number
  offRoute?: boolean
  nextPoint?: { lat?: number; lng?: number }
  path?: Array<{ lat?: number; lng?: number }>
  progressPath?: Array<{ lat?: number; lng?: number }>
  remainingPath?: Array<{ lat?: number; lng?: number }>
  stops?: Array<{ name?: string; lat?: number; lng?: number; status?: string }>
  updatedAt?: number
}

export type VendorMapPreferenceDoc = {
  iconKind?: 'truck' | 'motorcycle' | 'van' | 'pin' | string
  markerColor?: string
}

export type NotificationDoc = {
  title?: string
  message?: string
  body?: string
  createdByName?: string
  sellerName?: string
  data?: {
    sellerId?: string
    sellerName?: string
    [key: string]: unknown
  }
  type?: 'info' | 'warning' | 'success' | string
  read?: boolean
  createdAt?: number
}

