import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'

export function RequireAdmin() {
  const { ready, user, isAdmin, tokenError } = useAuth()
  const location = useLocation()

  if (!ready) {
    return <div style={{ padding: 24 }}>Validando sesión...</div>
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (!isAdmin) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
        <div style={{ maxWidth: 520, border: '1px solid #e5e7eb', borderRadius: 12, padding: 20, background: 'white' }}>
          <h2 style={{ marginTop: 0 }}>Acceso denegado</h2>
          <p>Tu cuenta no tiene el claim <strong>admin</strong> en Firebase Authentication.</p>
          {tokenError && <p style={{ color: '#b91c1c' }}>Detalle: {tokenError}</p>}
        </div>
      </div>
    )
  }

  return <Outlet />
}

