export type OrderWorkflowStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'in_route'
  | 'delivered'
  | 'invoiced'
  | 'partial_collection'
  | 'closed'
  | 'rejected'
  | 'cancelled'
  | 'returned'

export type OrderAction = {
  to: OrderWorkflowStatus
  label: string
  requiresReason?: boolean
}

function keyOf(raw?: string) {
  return String(raw ?? '').trim().toLowerCase().replace(/\s+/g, '_')
}

export function normalizeOrderStatus(raw?: string): OrderWorkflowStatus {
  const k = keyOf(raw)
  if (k === 'pending') return 'pending_approval'
  if (k === 'completed') return 'delivered'
  if (k === 'en_ruta') return 'in_route'
  if (k === 'paid') return 'closed'
  if (k === 'partial') return 'partial_collection'
  if (k === 'issued') return 'invoiced'
  if (k === 'open') return 'invoiced'
  if (
    k === 'draft' ||
    k === 'pending_approval' ||
    k === 'approved' ||
    k === 'in_route' ||
    k === 'delivered' ||
    k === 'invoiced' ||
    k === 'partial_collection' ||
    k === 'closed' ||
    k === 'rejected' ||
    k === 'cancelled' ||
    k === 'returned'
  ) return k
  return 'pending_approval'
}

export function nextActionsForStatus(raw?: string): OrderAction[] {
  const status = normalizeOrderStatus(raw)
  switch (status) {
    case 'draft':
      return [{ to: 'pending_approval', label: 'Enviar a aprobación' }]
    case 'pending_approval':
      return [
        { to: 'approved', label: 'Aprobar' },
        { to: 'rejected', label: 'Rechazar', requiresReason: true },
      ]
    case 'approved':
      return [
        { to: 'in_route', label: 'Pasar a ruta' },
        { to: 'cancelled', label: 'Cancelar', requiresReason: true },
      ]
    case 'in_route':
      return [
        { to: 'delivered', label: 'Marcar entregado' },
        { to: 'cancelled', label: 'Cancelar', requiresReason: true },
      ]
    case 'delivered':
      return [{ to: 'invoiced', label: 'Facturar pedido' }]
    case 'invoiced':
      return [
        { to: 'partial_collection', label: 'Registrar cobranza parcial' },
        { to: 'closed', label: 'Cerrar (pagado total)' },
      ]
    case 'partial_collection':
      return [{ to: 'closed', label: 'Cerrar (saldo en 0)' }]
    case 'closed':
    case 'rejected':
    case 'cancelled':
    case 'returned':
      return []
    default:
      return []
  }
}

