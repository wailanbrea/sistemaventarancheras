export type StatusTone = 'ok' | 'warn' | 'danger' | 'info'

type StatusDef = { label: string; tone: StatusTone }

const STATUS_MAP: Record<string, StatusDef> = {
  draft: { label: 'Borrador', tone: 'warn' },
  pending_approval: { label: 'Pendiente de aprobacion', tone: 'warn' },
  approved: { label: 'Aprobada', tone: 'info' },
  in_route: { label: 'En ruta', tone: 'info' },
  delivered: { label: 'Entregada', tone: 'ok' },
  invoiced: { label: 'Facturada', tone: 'info' },
  partial_collection: { label: 'Cobranza parcial', tone: 'info' },
  closed: { label: 'Cerrada', tone: 'ok' },
  rejected: { label: 'Rechazada', tone: 'danger' },
  cancelled: { label: 'Cancelada', tone: 'danger' },
  returned: { label: 'Devuelta', tone: 'danger' },

  open: { label: 'Abierta', tone: 'warn' },
  issued: { label: 'Emitida', tone: 'warn' },
  partial: { label: 'Parcial', tone: 'info' },
  paid: { label: 'Pagada', tone: 'ok' },
  overdue: { label: 'Vencida', tone: 'danger' },

  pending: { label: 'Pendiente', tone: 'warn' },
  completed: { label: 'Completada', tone: 'ok' },
  en_ruta: { label: 'En ruta', tone: 'info' },
}

function normalizeKey(raw?: string) {
  return String(raw ?? '').trim().toLowerCase().replace(/\s+/g, '_')
}

export function statusLabel(raw?: string) {
  const key = normalizeKey(raw)
  return STATUS_MAP[key]?.label ?? (raw && raw.trim() ? raw : '-')
}

export function statusTone(raw?: string): StatusTone {
  const key = normalizeKey(raw)
  if (STATUS_MAP[key]) return STATUS_MAP[key].tone
  if (key.includes('venc') || key.includes('reject') || key.includes('cancel')) return 'danger'
  if (key.includes('pag') || key.includes('paid') || key.includes('complet') || key.includes('closed')) return 'ok'
  if (key.includes('parc') || key.includes('route') || key.includes('ruta') || key.includes('approv') || key.includes('invoice')) return 'info'
  return 'warn'
}
