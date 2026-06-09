import { collection, limit, onSnapshot, orderBy, query, updateDoc, doc, writeBatch } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { signOut } from 'firebase/auth'
import { auth, db } from '../firebase'
import { pushSyncHeartbeat } from '../lib/sync'
import { useAuth } from '../auth/AuthProvider'
import type { NotificationDoc } from '../types'

const nav = [
  { to: '/', label: 'Dashboard', icon: 'dashboard' },
  { to: '/orders', label: 'Pedidos', icon: 'shopping_cart' },
  { to: '/deliveries', label: 'Entregas', icon: 'local_shipping' },
  { to: '/clients', label: 'Clientes', icon: 'groups' },
  { to: '/products', label: 'Productos', icon: 'inventory_2' },
  { to: '/invoices', label: 'Facturas', icon: 'receipt_long' },
  { to: '/receivables', label: 'Cuentas por Cobrar', icon: 'payments' },
  { to: '/vendor-locations', label: 'Ubicaciones', icon: 'location_on' },
  { to: '/routes', label: 'Rutas', icon: 'route' },
  { to: '/users', label: 'Usuarios', icon: 'person' },
  { to: '/settings', label: 'Configuración', icon: 'settings' },
]

function getNotificationBody(n: NotificationDoc) {
  const seller = n.createdByName ?? n.sellerName ?? n.data?.sellerName
  if (n.body) return seller ? `${n.body} · ${seller}` : n.body
  if (n.message) return seller ? `${n.message} · ${seller}` : n.message
  return seller ? `Actualización registrada por ${seller}.` : 'Actualización registrada en el sistema.'
}

export function AppShell() {
  const { email } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [notifOpen, setNotifOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [notifications, setNotifications] = useState<Array<{ id: string; data: NotificationDoc }>>([])
  const [closingIds, setClosingIds] = useState<Record<string, true>>({})
  const [globalSearch, setGlobalSearch] = useState('')

  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(20)),
      (snap) => setNotifications(snap.docs.map((d) => ({ id: d.id, data: d.data() as NotificationDoc }))),
    )
  }, [])

  useEffect(() => {
    void pushSyncHeartbeat(email ?? 'admin')
    const id = window.setInterval(() => {
      void pushSyncHeartbeat(email ?? 'admin')
    }, 30000)
    return () => window.clearInterval(id)
  }, [email])

  useEffect(() => {
    setMoreOpen(false)
  }, [location.pathname])

  const unread = useMemo(() => notifications.filter((n) => !n.data.read), [notifications])
  const unreadCount = unread.length

  async function markOneAsRead(id: string) {
    if (closingIds[id]) return
    setClosingIds((prev) => ({ ...prev, [id]: true }))
    window.setTimeout(async () => {
      await updateDoc(doc(db, 'notifications', id), { read: true })
      setClosingIds((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
    }, 200)
  }

  async function markAllAsRead() {
    if (unread.length === 0) return
    const batch = writeBatch(db)
    unread.forEach((n) => batch.update(doc(db, 'notifications', n.id), { read: true }))
    await batch.commit()
  }

  function runGlobalSearch() {
    const q = globalSearch.trim()
    if (!q) return
    const lower = q.toLowerCase()
    if (lower.startsWith('ord') || lower.includes('pedido')) {
      navigate(`/orders?q=${encodeURIComponent(q)}`)
      return
    }
    if (lower.includes('entrega') || lower.includes('delivery')) {
      navigate(`/deliveries?q=${encodeURIComponent(q)}`)
      return
    }
    if (lower.includes('factura')) {
      navigate(`/invoices?q=${encodeURIComponent(q)}`)
      return
    }
    if (lower.includes('cxc') || lower.includes('cobrar')) {
      navigate(`/receivables?q=${encodeURIComponent(q)}`)
      return
    }
    if (lower.includes('cliente')) {
      navigate(`/clients?q=${encodeURIComponent(q)}`)
      return
    }
    if (lower.includes('producto') || lower.includes('inventario') || lower.includes('sku')) {
      navigate(`/products?q=${encodeURIComponent(q)}`)
      return
    }
    navigate(`/orders?q=${encodeURIComponent(q)}`)
  }

  return (
    <div className="aq-shell">
      <aside className="aq-sidebar">
        <Link to="/" className="aq-brand">
          <div className="aq-brand-title">AdminVentas</div>
          <div className="aq-brand-subtitle">GESTIÓN CORPORATIVA</div>
        </Link>

        <nav className="aq-nav">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `aq-nav-link${isActive ? ' active' : ''}`}>
              <span className="material-symbols-outlined">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <button onClick={() => signOut(auth)} className="aq-btn" style={{ marginTop: 'auto', width: '100%' }}>
          <span className="material-symbols-outlined">logout</span>
          Cerrar Sesión
        </button>
      </aside>

      <div className="aq-layout">
        <header className="aq-topbar">
          <div className="aq-top-search-wrap">
            <input
              className="aq-top-search"
              placeholder="Buscar pedidos, entregas, clientes o facturas..."
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runGlobalSearch()
              }}
            />
          </div>
          <div className="aq-user">
            <button className="aq-icon-btn" onClick={() => setNotifOpen((v) => !v)}>
              <span className="material-symbols-outlined aq-top-icon">notifications</span>
              {unreadCount > 0 && <span className="aq-notif-dot">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            </button>
            <button className="aq-icon-btn" onClick={() => navigate('/settings')}>
              <span className="material-symbols-outlined aq-top-icon">settings</span>
            </button>
            <div className="aq-user-box">
              <strong>Admin Usuario</strong>
              <span>{email}</span>
            </div>
            <span className="aq-avatar">AU</span>
          </div>
          {notifOpen && (
            <div className="aq-notif-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px 8px' }}>
                <h4 style={{ margin: 0 }}>Notificaciones</h4>
                <button className="aq-btn" onClick={() => void markAllAsRead()} disabled={unread.length === 0}>Marcar todas</button>
              </div>
              {unread.length === 0 && <p>Sin notificaciones pendientes.</p>}
              {unread.map((n) => (
                <article
                  key={n.id}
                  className={`aq-notif-item${closingIds[n.id] ? ' aq-notif-item-closing' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => void markOneAsRead(n.id)}
                >
                  <strong>{n.data.title ?? 'Nueva actividad'}</strong>
                  <p>{getNotificationBody(n.data)}</p>
                </article>
              ))}
            </div>
          )}
        </header>

        <main className="aq-main">
          <Outlet />
        </main>

        <nav className="aq-mobile-nav">
          <button className={`aq-mobile-nav-item${location.pathname === '/' ? ' active' : ''}`} onClick={() => navigate('/')}>
            <span className="material-symbols-outlined">home</span>
            <span>Inicio</span>
          </button>
          <button className={`aq-mobile-nav-item${location.pathname.startsWith('/orders') ? ' active' : ''}`} onClick={() => navigate('/orders')}>
            <span className="material-symbols-outlined">shopping_cart</span>
            <span>Pedidos</span>
          </button>
          <button className={`aq-mobile-nav-item${location.pathname.startsWith('/products') ? ' active' : ''}`} onClick={() => navigate('/products')}>
            <span className="material-symbols-outlined">inventory_2</span>
            <span>Productos</span>
          </button>
          <button className={`aq-mobile-nav-item${location.pathname.startsWith('/receivables') ? ' active' : ''}`} onClick={() => navigate('/receivables')}>
            <span className="material-symbols-outlined">payments</span>
            <span>CxC</span>
          </button>
          <button className={`aq-mobile-nav-item${moreOpen ? ' active' : ''}`} onClick={() => setMoreOpen((v) => !v)}>
            <span className="material-symbols-outlined">menu</span>
            <span>Más</span>
          </button>
        </nav>

        {moreOpen && (
          <div className="aq-mobile-more-overlay" onClick={() => setMoreOpen(false)}>
            <div className="aq-mobile-more-sheet" onClick={(e) => e.stopPropagation()}>
              <h4>Más opciones</h4>
              <div className="aq-mobile-more-grid">
                <button onClick={() => { setMoreOpen(false); navigate('/invoices') }}><span className="material-symbols-outlined">receipt_long</span>Facturas</button>
                <button onClick={() => { setMoreOpen(false); navigate('/deliveries') }}><span className="material-symbols-outlined">local_shipping</span>Entregas</button>
                <button onClick={() => { setMoreOpen(false); navigate('/clients') }}><span className="material-symbols-outlined">groups</span>Clientes</button>
                <button onClick={() => { setMoreOpen(false); navigate('/vendor-locations') }}><span className="material-symbols-outlined">location_on</span>Ubicaciones</button>
                <button onClick={() => { setMoreOpen(false); navigate('/routes') }}><span className="material-symbols-outlined">route</span>Rutas</button>
                <button onClick={() => { setMoreOpen(false); navigate('/users') }}><span className="material-symbols-outlined">person</span>Usuarios</button>
                <button onClick={() => { setMoreOpen(false); navigate('/settings') }}><span className="material-symbols-outlined">settings</span>Configuración</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
