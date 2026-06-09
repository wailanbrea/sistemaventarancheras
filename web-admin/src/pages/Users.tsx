import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { ListState } from '../components/ListState'
import { PageHeader } from '../components/PageHeader'
import { db } from '../firebase'
import { useUsersRealtime } from '../hooks/useRealtimeCollections'
import { formatDate } from '../lib/format'
import { recordSyncChange, stampSyncMeta } from '../lib/sync'
import type { UserDoc } from '../types'

type Row = { id: string; data: UserDoc }

type SignUpResult = {
  localId: string
  email: string
}

export function UsersPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState('vendor')
  const [newActive, setNewActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState<{ name: string; email: string; role: string; active: boolean }>({ name: '', email: '', role: 'vendor', active: true })
  const [hint, setHint] = useState('')
  const usersRt = useUsersRealtime()

  useEffect(() => {
    setRows(usersRt.rows as Row[])
    setLoading(usersRt.loading)
    setError(usersRt.error)
  }, [usersRt.rows, usersRt.loading, usersRt.error])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return rows
    return rows.filter((r) => (r.data.name ?? '').toLowerCase().includes(s) || (r.data.email ?? '').toLowerCase().includes(s))
  }, [rows, q])

  async function createAuthUser(email: string, password: string): Promise<SignUpResult> {
    const apiKey = import.meta.env.VITE_FIREBASE_API_KEY
    if (!apiKey) throw new Error('Falta VITE_FIREBASE_API_KEY')

    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    })

    const data = await res.json()
    if (!res.ok) {
      const msg = data?.error?.message ?? 'No se pudo crear usuario en Auth'
      throw new Error(msg)
    }

    return { localId: data.localId as string, email: data.email as string }
  }

  async function createUser() {
    setHint('')
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 6) {
      setHint('Completa nombre, email y contraseña (mínimo 6 caracteres).')
      return
    }

    setSaving(true)
    try {
      const email = newEmail.trim().toLowerCase()
      const authUser = await createAuthUser(email, newPassword)
      const now = Date.now()

      const userPayload = {
        uid: authUser.localId,
        name: newName.trim(),
        email,
        role: newRole,
        active: newActive,
        createdAt: now,
      }
      await setDoc(
        doc(db, 'users', authUser.localId),
        stampSyncMeta(userPayload as unknown as Record<string, unknown>, 'web-admin'),
        { merge: true },
      )
      await recordSyncChange({ entity: 'users', entityId: authUser.localId, operation: 'create', actor: 'web-admin', payload: userPayload as unknown as Record<string, unknown> })

      if (newRole === 'admin') {
        setHint(`Usuario creado. Falta claim admin en Auth: npm run set-admin-claim -- --email ${email} --serviceAccount <ruta-json>`)
      } else {
        setHint('Usuario creado en Auth y Firestore.')
      }

      setNewName('')
      setNewEmail('')
      setNewPassword('')
      setNewRole('vendor')
      setNewActive(true)
    } catch (e: any) {
      setHint(`Error creando usuario: ${e?.message ?? 'desconocido'}`)
    } finally {
      setSaving(false)
    }
  }

  async function updateUser(id: string, patch: Partial<UserDoc>) {
    await updateDoc(doc(db, 'users', id), stampSyncMeta(patch as Record<string, unknown>, 'web-admin'))
    await recordSyncChange({ entity: 'users', entityId: id, operation: 'update', actor: 'web-admin', payload: patch as Record<string, unknown> })
  }

  function startEdit(row: Row) {
    setEditingId(row.id)
    setEditDraft({
      name: String(row.data.name ?? ''),
      email: String(row.data.email ?? ''),
      role: String(row.data.role ?? 'vendor'),
      active: Boolean(row.data.active),
    })
  }

  function cancelEdit() {
    setEditingId(null)
    setEditDraft({ name: '', email: '', role: 'vendor', active: true })
  }

  async function saveEdit(id: string) {
    const name = editDraft.name.trim()
    const email = editDraft.email.trim().toLowerCase()
    if (!name || !email) {
      setHint('Nombre y email son obligatorios para guardar cambios.')
      return
    }
    setUpdatingId(id)
    setHint('')
    try {
      await updateUser(id, { name, email, role: editDraft.role, active: editDraft.active } as Partial<UserDoc>)
      setHint('Usuario actualizado en Firestore.')
      cancelEdit()
    } finally {
      setUpdatingId(null)
    }
  }

  async function removeUser(id: string, name?: string) {
    const ok = window.confirm(`¿Eliminar usuario "${name ?? id}"? Se elimina del panel web.`)
    if (!ok) return
    setDeletingId(id)
    try {
      await deleteDoc(doc(db, 'users', id))
      await recordSyncChange({ entity: 'users', entityId: id, operation: 'delete', actor: 'web-admin' })
      setHint('Usuario eliminado de Firestore. Si existe en Auth, debe eliminarse desde backend/Admin SDK.')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section>
      <PageHeader title="Usuarios" subtitle="Administracion de usuarios y roles" />
      <div className="aq-filters" style={{ display: 'grid', gap: 10 }}>
        <input className="aq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o email" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr .8fr .7fr .7fr', gap: 8 }}>
          <input className="aq-input" placeholder="Nombre" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <input className="aq-input" placeholder="Email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <input className="aq-input" placeholder="Contraseña temporal" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          <select className="aq-input" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
            <option value="vendor">vendor</option>
            <option value="admin">admin</option>
          </select>
          <label className="aq-input" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={newActive} onChange={(e) => setNewActive(e.target.checked)} /> Activo
          </label>
          <button className="aq-btn aq-btn-primary" onClick={() => void createUser()} disabled={saving}>{saving ? 'Guardando...' : 'Crear'}</button>
        </div>
        {hint && <div className="aq-sub">{hint}</div>}
      </div>
      <div className="aq-panel">
        <div className="aq-grid-header" style={{ gridTemplateColumns: '1fr 1fr .7fr .7fr .8fr 1.2fr' }}>
          <div>Nombre</div><div>Email</div><div>Rol</div><div>Activo</div><div>Actualizado</div><div>Acción</div>
        </div>
        <ListState loading={loading} error={error} empty={!loading && filtered.length === 0} emptyText="Sin usuarios." />
        {!loading && !error && filtered.map((r) => (
          <div key={r.id} className="aq-grid-row" style={{ gridTemplateColumns: '1fr 1fr .7fr .7fr .8fr 1.2fr' }}>
            <div>
              {editingId === r.id ? (
                <input
                  className="aq-input"
                  value={editDraft.name}
                  onChange={(e) => setEditDraft((s) => ({ ...s, name: e.target.value }))}
                  placeholder="Nombre"
                />
              ) : (
                r.data.name ?? '—'
              )}
            </div>
            <div>
              {editingId === r.id ? (
                <input
                  className="aq-input"
                  type="email"
                  value={editDraft.email}
                  onChange={(e) => setEditDraft((s) => ({ ...s, email: e.target.value }))}
                  placeholder="Email"
                />
              ) : (
                r.data.email ?? '—'
              )}
            </div>
            <div>
              <select
                className="aq-input"
                style={{ maxWidth: 130 }}
                value={editingId === r.id ? editDraft.role : String(r.data.role ?? 'vendor')}
                onChange={(e) => {
                  if (editingId === r.id) {
                    setEditDraft((s) => ({ ...s, role: e.target.value }))
                  } else {
                    void updateUser(r.id, { role: e.target.value })
                  }
                }}
              >
                <option value="vendor">vendor</option>
                <option value="admin">admin</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={editingId === r.id ? editDraft.active : Boolean(r.data.active)}
                  onChange={(e) => {
                    if (editingId === r.id) {
                      setEditDraft((s) => ({ ...s, active: e.target.checked }))
                    } else {
                      void updateUser(r.id, { active: e.target.checked })
                    }
                  }}
                />
                {(editingId === r.id ? editDraft.active : Boolean(r.data.active)) ? 'Si' : 'No'}
              </label>
            </div>
            <div>{formatDate(r.data.updatedAt)}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {editingId === r.id ? (
                <>
                  <button className="aq-btn aq-btn-primary" disabled={updatingId === r.id} onClick={() => void saveEdit(r.id)}>
                    {updatingId === r.id ? 'Guardando...' : 'Guardar'}
                  </button>
                  <button className="aq-btn" onClick={cancelEdit}>Cancelar</button>
                </>
              ) : (
                <button className="aq-btn" onClick={() => startEdit(r)}>Editar</button>
              )}
              <button className="aq-icon-danger" title="Eliminar" aria-label="Eliminar" disabled={deletingId === r.id} onClick={() => void removeUser(r.id, r.data.name)}>×</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}



