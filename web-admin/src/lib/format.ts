export function formatCurrency(value?: number | null) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '—'
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value)
}

export function toMillis(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (value instanceof Date) return value.getTime()
  if (value && typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; _seconds?: number; seconds?: number }
    if (typeof maybe.toMillis === 'function') {
      const v = maybe.toMillis()
      return Number.isFinite(v) ? v : undefined
    }
    if (typeof maybe._seconds === 'number') return maybe._seconds * 1000
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000
  }
  return undefined
}

export function formatDate(value?: unknown) {
  const millis = toMillis(value)
  if (typeof millis !== 'number') return '—'
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(millis)
}

const BUSINESS_TYPE_LABELS: Record<string, string> = {
  colmado: 'Colmado',
  minimarket: 'Minimarket',
  almacen: 'Almacén',
  liquor_store: 'Licorería',
  otro: 'Otro',
}

export function formatBusinessTypeLabel(value?: string | null) {
  const key = String(value ?? 'otro').toLowerCase().trim()
  return BUSINESS_TYPE_LABELS[key] ?? (value ? String(value) : 'Sin tipo')
}
