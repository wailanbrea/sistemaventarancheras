import { signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { auth } from '../firebase'

export function LoginPage() {
  const { user, isAdmin, tokenError } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const from = (location.state as { from?: string } | null)?.from ?? '/'

  if (user && isAdmin) {
    return <Navigate to={from} replace />
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible iniciar sesion')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="aq-login">
      <div className="aq-login-card">
        <form onSubmit={onSubmit} className="aq-login-form">
          <h1 className="aq-login-brand">Aqualit System</h1>
          <p className="aq-login-subbrand">Acceso administrativo seguro</p>

          {user && !isAdmin && (
            <div className="aq-state error" style={{ marginBottom: 12, fontSize: 13 }}>
              Usuario autenticado ({user.email}) pero sin claim admin=true.
              {tokenError && <div style={{ marginTop: 6 }}>Detalle: {tokenError}</div>}
              <div style={{ marginTop: 8 }}>
                <button type="button" onClick={() => signOut(auth)} className="aq-btn">
                  Cerrar sesion
                </button>
              </div>
            </div>
          )}

          <label className="aq-login-label">Correo electronico</label>
          <input className="aq-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />

          <label className="aq-login-label">Contrasena</label>
          <input className="aq-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />

          {error && <p style={{ color: '#b91c1c' }}>{error}</p>}

          <button type="submit" disabled={busy} className="aq-btn aq-btn-primary" style={{ width: '100%', marginTop: 14, padding: 12 }}>
            {busy ? 'Ingresando...' : 'Entrar al panel'}
          </button>
        </form>

        <aside className="aq-login-hero">
          <div>
            <h2>Gestion central para operaciones comerciales</h2>
            <p>Controla pedidos, clientes, cobros, ubicaciones y rutas en tiempo real con una interfaz profesional.</p>
          </div>

          <div className="aq-kpis">
            <div className="aq-kpi">
              <strong>24/7</strong>
              <span>Disponibilidad operativa</span>
            </div>
            <div className="aq-kpi">
              <strong>RT</strong>
              <span>Datos en tiempo real</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
