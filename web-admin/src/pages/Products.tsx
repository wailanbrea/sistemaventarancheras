import { collection, deleteDoc, doc, setDoc } from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db, storage } from '../firebase'
import { useOrdersRealtime, useProductsRealtime } from '../hooks/useRealtimeCollections'
import { formatCurrency, formatDate, toMillis } from '../lib/format'
import { recordSyncChange, stampSyncMeta } from '../lib/sync'
import type { OrderDoc } from '../types'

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

type ProductRow = { id: string; data: ProductDoc }

type ProductInsight = {
  id: string
  name: string
  sku: string
  stock: number
  minStock: number
  price: number
  expiry?: number
  soldQty: number
  soldOrders: number
  imageUrl?: string
}

type ProductForm = {
  name: string
  sku: string
  stock: string
  minStock: string
  price: string
  salePrice: string
  expiryDate: string
  category: string
  imageUrl: string
}

const EMPTY_FORM: ProductForm = {
  name: '',
  sku: '',
  stock: '0',
  minStock: '0',
  price: '0',
  salePrice: '0',
  expiryDate: '',
  category: '',
  imageUrl: '',
}

function daysTo(date?: number) {
  if (!date) return undefined
  return Math.ceil((date - Date.now()) / 86400000)
}

function toInputDate(millis?: number) {
  if (!millis) return ''
  const d = new Date(millis)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function fromInputDate(v: string): number | undefined {
  if (!v) return undefined
  const t = new Date(`${v}T12:00:00`).getTime()
  return Number.isFinite(t) ? t : undefined
}

export function ProductsPage() {
  const [products, setProducts] = useState<ProductRow[]>([])
  const [orders, setOrders] = useState<Array<{ id: string; data: OrderDoc }>>([])
  const [q, setQ] = useState('')
  const [params] = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const productsRt = useProductsRealtime()
  const ordersRt = useOrdersRealtime()

  useEffect(() => {
    setProducts(productsRt.rows as ProductRow[])
    setLoading(productsRt.loading || ordersRt.loading)
    setError(productsRt.error || ordersRt.error)
  }, [productsRt.rows, productsRt.loading, productsRt.error, ordersRt.loading, ordersRt.error])

  useEffect(() => {
    setOrders(ordersRt.rows as Array<{ id: string; data: OrderDoc }>)
  }, [ordersRt.rows])

  useEffect(() => {
    const sq = params.get('q')
    if (sq) setQ(sq)
  }, [params])

  const insights = useMemo<ProductInsight[]>(() => {
    const sales = new Map<string, { qty: number; orders: number }>()

    for (const order of orders) {
      const lines = Array.isArray(order.data.lines) ? order.data.lines : []
      const touched = new Set<string>()
      for (const line of lines) {
        const pid = line.productId ?? ''
        if (!pid) continue
        const curr = sales.get(pid) ?? { qty: 0, orders: 0 }
        curr.qty += Number(line.qty ?? line.quantity ?? 0)
        if (!touched.has(pid)) {
          curr.orders += 1
          touched.add(pid)
        }
        sales.set(pid, curr)
      }
    }

    return products.map((p) => {
      const sold = sales.get(p.id) ?? { qty: 0, orders: 0 }
      return {
        id: p.id,
        name: p.data.name ?? p.id,
        sku: p.data.sku ?? '—',
        stock: Number(p.data.stock ?? 0),
        minStock: Number(p.data.minStock ?? 0),
        price: Number(p.data.salePrice ?? p.data.price ?? 0),
        expiry: toMillis(p.data.expiryDate),
        soldQty: sold.qty,
        soldOrders: sold.orders,
        imageUrl: p.data.imageUrl,
      }
    })
  }, [products, orders])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return insights
    return insights.filter((p) => p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || p.id.toLowerCase().includes(s))
  }, [insights, q])

  const lowStock = useMemo(() => insights.filter((p) => p.stock <= p.minStock), [insights])
  const expiring = useMemo(
    () => insights.filter((p) => {
      const d = daysTo(p.expiry)
      return typeof d === 'number' && d <= 30
    }),
    [insights],
  )
  const topSold = useMemo(() => [...insights].sort((a, b) => b.soldQty - a.soldQty).slice(0, 8), [insights])

  function openCreate() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setImageFile(null)
    setShowForm(true)
  }

  function openEdit(product: ProductRow) {
    setEditingId(product.id)
    setForm({
      name: product.data.name ?? '',
      sku: product.data.sku ?? '',
      stock: String(product.data.stock ?? 0),
      minStock: String(product.data.minStock ?? 0),
      price: String(product.data.price ?? 0),
      salePrice: String(product.data.salePrice ?? 0),
      expiryDate: toInputDate(toMillis(product.data.expiryDate)),
      category: product.data.category ?? '',
      imageUrl: product.data.imageUrl ?? '',
    })
    setImageFile(null)
    setShowForm(true)
  }

  async function uploadProductImage(productId: string, file: File) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const fileRef = ref(storage, `products/${productId}/${Date.now()}-${safeName}`)
    await uploadBytes(fileRef, file)
    return getDownloadURL(fileRef)
  }

  async function saveProduct() {
    if (!form.name.trim()) return

    setSaving(true)
    try {
      const productId = editingId ?? doc(collection(db, 'products')).id
      let imageUrl = form.imageUrl.trim()

      if (imageFile) {
        imageUrl = await uploadProductImage(productId, imageFile)
      }

      const payload: ProductDoc = {
        name: form.name.trim(),
        sku: form.sku.trim(),
        stock: Number(form.stock) || 0,
        minStock: Number(form.minStock) || 0,
        price: Number(form.price) || 0,
        salePrice: Number(form.salePrice) || 0,
        expiryDate: fromInputDate(form.expiryDate),
        category: form.category.trim(),
        imageUrl,
        updatedAt: Date.now(),
      }

      await setDoc(doc(db, 'products', productId), stampSyncMeta({
        ...payload as unknown as Record<string, unknown>,
        ...(editingId ? {} : { createdAt: Date.now() }),
      }, 'web-admin'), { merge: true })
      await recordSyncChange({
        entity: 'products',
        entityId: productId,
        operation: editingId ? 'update' : 'create',
        actor: 'web-admin',
        payload: payload as unknown as Record<string, unknown>,
      })

      setShowForm(false)
      setEditingId(null)
      setForm(EMPTY_FORM)
      setImageFile(null)
    } finally {
      setSaving(false)
    }
  }

  async function removeProduct(id: string, name: string) {
    const ok = window.confirm(`¿Eliminar producto "${name}"? Esta acción no se puede deshacer.`)
    if (!ok) return
    setDeletingId(id)
    try {
      await deleteDoc(doc(db, 'products', id))
      await recordSyncChange({ entity: 'products', entityId: id, operation: 'delete', actor: 'web-admin' })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section>
      <PageHeader title="Productos" subtitle="Catálogo comercial y analítica de inventario" />

      <div className="aq-orders-stats-grid" style={{ marginBottom: 12 }}>
        <article className="aq-orders-stat"><span>Total catálogo</span><strong>{insights.length}</strong></article>
        <article className="aq-orders-stat"><span>Agotándose</span><strong>{lowStock.length}</strong></article>
        <article className="aq-orders-stat"><span>{'Por vencer (<=30d)'}</span><strong>{expiring.length}</strong></article>
        <article className="aq-orders-stat"><span>Más vendido</span><strong>{topSold[0]?.name ?? '—'}</strong></article>
      </div>

      <div className="aq-filters" style={{ marginBottom: 12, display: 'flex', gap: 8 }}>
        <input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto por nombre, SKU o ID" />
        <button className="aq-btn aq-btn-primary" onClick={openCreate}>Nuevo producto</button>
      </div>

      {showForm && (
        <div className="aq-detail-card" style={{ marginBottom: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <input className="aq-input" placeholder="Nombre" value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} />
            <input className="aq-input" placeholder="SKU" value={form.sku} onChange={(e) => setForm((s) => ({ ...s, sku: e.target.value }))} />
            <input className="aq-input" placeholder="Categoría" value={form.category} onChange={(e) => setForm((s) => ({ ...s, category: e.target.value }))} />
            <input className="aq-input" type="number" min={0} placeholder="Stock" value={form.stock} onChange={(e) => setForm((s) => ({ ...s, stock: e.target.value }))} />
            <input className="aq-input" type="number" min={0} placeholder="Stock mínimo" value={form.minStock} onChange={(e) => setForm((s) => ({ ...s, minStock: e.target.value }))} />
            <input className="aq-input" type="date" value={form.expiryDate} onChange={(e) => setForm((s) => ({ ...s, expiryDate: e.target.value }))} />
            <input className="aq-input" type="number" min={0} step="0.01" placeholder="Precio" value={form.price} onChange={(e) => setForm((s) => ({ ...s, price: e.target.value }))} />
            <input className="aq-input" type="number" min={0} step="0.01" placeholder="Precio venta" value={form.salePrice} onChange={(e) => setForm((s) => ({ ...s, salePrice: e.target.value }))} />
            <input className="aq-input" placeholder="URL imagen (opcional)" value={form.imageUrl} onChange={(e) => setForm((s) => ({ ...s, imageUrl: e.target.value }))} />
            <input className="aq-input" type="file" accept="image/*" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'end', gap: 8, marginTop: 10 }}>
            <button className="aq-btn" onClick={() => setShowForm(false)}>Cancelar</button>
            <button className="aq-btn aq-btn-primary" disabled={saving} onClick={() => void saveProduct()}>{saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear producto'}</button>
          </div>
        </div>
      )}

      <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin productos." />

      {!loading && !error && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 12 }}>
          {filtered.map((p) => {
            const d = daysTo(p.expiry)
            const low = p.stock <= p.minStock
            const exp = typeof d === 'number' && d <= 30
            return (
              <article key={p.id} className="aq-route-card" style={{ display: 'grid', gap: 8 }}>
                <div style={{ width: '100%', aspectRatio: '4/3', borderRadius: 10, overflow: 'hidden', background: '#eef2f8' }}>
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#64748b' }}>Sin imagen</div>
                  )}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                  <span className={`aq-status ${low ? 'danger' : 'ok'}`}>{low ? 'Bajo stock' : 'Stock OK'}</span>
                  {exp && <span className="aq-status warn">{d! < 0 ? `Vencido ${Math.abs(d!)}d` : `Vence ${d}d`}</span>}
                </div>
                <h3 style={{ margin: 0 }}>{p.name}</h3>
                <p>{p.sku} · {p.id}</p>
                <div className="aq-route-card-meta">
                  <div><strong>Precio</strong><span>{formatCurrency(p.price)}</span></div>
                  <div><strong>Stock</strong><span>{p.stock} / mín {p.minStock}</span></div>
                  <div><strong>Vendidos</strong><span>{p.soldQty} u. ({p.soldOrders} pedidos)</span></div>
                  <div><strong>Vence</strong><span>{p.expiry ? formatDate(p.expiry) : '—'}</span></div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'end', gap: 8, alignItems: 'center' }}>
                  <button className="aq-icon-danger" title="Eliminar" aria-label="Eliminar" disabled={deletingId === p.id} onClick={() => void removeProduct(p.id, p.name)}>×</button>
                  <button className="aq-btn" onClick={() => openEdit(products.find((x) => x.id === p.id)!)}>Editar</button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}


