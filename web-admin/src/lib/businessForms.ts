export type PaymentMethod = 'efectivo' | 'transferencia' | 'credito'
export type DispatchMode = 'inmediata' | 'programada'
export type BusinessType = 'colmado' | 'minimarket' | 'almacen' | 'liquor_store' | 'otro'

export type ContactInfo = {
  name: string
  businessName?: string
  rnc?: string
  idCard?: string
  phone?: string
  mobile?: string
  email?: string
  address?: string
}

export type OrderLine = {
  productId?: string
  sku?: string
  productName: string
  quantity: number
  unitPrice: number
  subtotal: number
}

export type MerchExecution = {
  productCold: boolean
  productVisible: boolean
  popMaterial: boolean
  notes?: string
}

export type UnifiedOrderForm = {
  orderNumber?: string
  createdAt: number
  sellerUid: string
  sellerName: string
  zone?: string
  client: ContactInfo
  businessType?: BusinessType
  lines: OrderLine[]
  subtotal: number
  tax: number
  total: number
  paymentMethod: PaymentMethod
  bankName?: string
  bankAccount?: string
  dispatchMode: DispatchMode
  deliveryDate?: number
  execution?: MerchExecution
  observations?: string
  signatures?: {
    clientSignedName?: string
    sellerSignedName?: string
    clientSignedAt?: number
    sellerSignedAt?: number
  }
}

export type ConsignmentForm = {
  docNumber?: string
  createdAt: number
  termDays: number
  consignor: ContactInfo
  consignee: ContactInfo
  lines: OrderLine[]
  totalMerchandise: number
  paymentMethod: Exclude<PaymentMethod, 'credito'> | 'credito'
  dueDate: number
  conditionsAccepted: {
    ownerKeepsProperty: boolean
    returnUnsoldAtDueDate: boolean
    careCommitment: boolean
    lossDamageCharge: boolean
  }
  observations?: string
  signatures?: {
    consignorSignedName?: string
    consigneeSignedName?: string
    consignorSignedAt?: number
    consigneeSignedAt?: number
  }
}

export function calcLineSubtotal(quantity: number, unitPrice: number) {
  return Number((Math.max(0, quantity) * Math.max(0, unitPrice)).toFixed(2))
}

export function calcTotals(lines: OrderLine[], taxRate = 0.18) {
  const subtotal = Number(lines.reduce((a, l) => a + Number(l.subtotal || 0), 0).toFixed(2))
  const tax = Number((subtotal * taxRate).toFixed(2))
  const total = Number((subtotal + tax).toFixed(2))
  return { subtotal, tax, total }
}

export function validateOrderForm(form: UnifiedOrderForm): string[] {
  const errors: string[] = []
  if (!form.sellerUid) errors.push('Falta vendedor (sellerUid).')
  if (!form.sellerName) errors.push('Falta nombre de vendedor.')
  if (!form.client?.name && !form.client?.businessName) errors.push('Falta cliente.')
  if (!form.lines?.length) errors.push('Debe incluir al menos un producto.')
  if (!form.paymentMethod) errors.push('Debe definir método de pago.')
  if (form.dispatchMode === 'programada' && !form.deliveryDate) errors.push('Falta fecha de entrega programada.')
  if (form.lines?.some((l) => l.quantity <= 0)) errors.push('Hay productos con cantidad inválida.')
  return errors
}

export function validateConsignmentForm(form: ConsignmentForm): string[] {
  const errors: string[] = []
  if (!form.consignor?.name && !form.consignor?.businessName) errors.push('Falta consignante.')
  if (!form.consignee?.name && !form.consignee?.businessName) errors.push('Falta consignatario.')
  if (!form.lines?.length) errors.push('La consignación debe incluir productos.')
  if (!form.termDays || form.termDays <= 0) errors.push('Plazo de consignación inválido.')
  if (!form.dueDate) errors.push('Falta fecha límite de pago/devolución.')
  if (form.lines?.some((l) => l.quantity <= 0)) errors.push('Hay productos con cantidad inválida.')
  return errors
}
