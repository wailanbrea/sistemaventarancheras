import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { useEffect, useMemo, useState } from 'react'
import { auth } from '../firebase'

type Props = {
  children: React.ReactNode
}

export function AuthGate({ children }: Props) {
  const [ready, setReady] = useState(false)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUserEmail(u?.email ?? null)
      setReady(true)
    })
    return () => unsub()
  }, [])

  const isAuthed = useMemo(() => Boolean(userEmail), [userEmail])

  if (!ready) {
    return (
      <div style={{ padding: 24, fontFamily: 'system-ui' }}>
        <strong>Cargando…</strong>
      </div>
    )
  }

  if (!isAuthed) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', fontFamily: 'system-ui' }}>
        <div style={{ width: 360, padding: 20, border: '1px solid #e5e7eb', borderRadius: 12 }}>
          <h2 style={{ margin: 0, marginBottom: 10 }}>VentasRancheras Admin</h2>
          <p style={{ marginTop: 0, color: '#6b7280' }}>Inicia sesión con tu cuenta admin.</p>
          <label style={{ display: 'block', fontSize: 12, color: '#374151' }}>Correo</label>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ width: '100%', padding: 10, marginTop: 6, marginBottom: 12, borderRadius: 10, border: '1px solid #d1d5db' }}
            placeholder="admin@bsolutions.dev"
          />
          <label style={{ display: 'block', fontSize: 12, color: '#374151' }}>Contraseña</label>
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ width: '100%', padding: 10, marginTop: 6, marginBottom: 12, borderRadius: 10, border: '1px solid #d1d5db' }}
            type="password"
            placeholder="••••••"
          />
          {error && <div style={{ color: '#b91c1c', fontSize: 12, marginBottom: 10 }}>{error}</div>}
          <button
            disabled={busy}
            onClick={async () => {
              setError(null)
              setBusy(true)
              try {
                await signInWithEmailAndPassword(auth, email.trim(), password)
              } catch (e: any) {
                setError(e?.message ?? 'No se pudo iniciar sesión')
              } finally {
                setBusy(false)
              }
            }}
            style={{
              width: '100%',
              padding: 10,
              borderRadius: 10,
              border: 'none',
              background: '#005DAC',
              color: 'white',
              cursor: busy ? 'not-allowed' : 'pointer',
              fontWeight: 600,
            }}
          >
            {busy ? 'Entrando…' : 'Entrar'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: 'system-ui' }}>
      <div
        style={{
          padding: '10px 16px',
          borderBottom: '1px solid #e5e7eb',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'sticky',
          top: 0,
          background: 'white',
          zIndex: 5,
        }}
      >
        <strong>VentasRancheras Admin</strong>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: '#6b7280', fontSize: 12 }}>{userEmail}</span>
          <button
            onClick={() => signOut(auth)}
            style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid #d1d5db', background: 'white', cursor: 'pointer' }}
          >
            Cerrar sesión
          </button>
        </div>
      </div>
      {children}
    </div>
  )
}

