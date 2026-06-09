import { onAuthStateChanged, type User } from 'firebase/auth'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { auth } from '../firebase'

type AuthContextValue = {
  ready: boolean
  user: User | null
  email: string | null
  isAdmin: boolean
  tokenError: string | null
}

const AuthContext = createContext<AuthContextValue>({
  ready: false,
  user: null,
  email: null,
  isAdmin: false,
  tokenError: null,
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [tokenError, setTokenError] = useState<string | null>(null)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setTokenError(null)
      setUser(currentUser)

      if (!currentUser) {
        setIsAdmin(false)
        setReady(true)
        return
      }

      try {
        const tokenResult = await currentUser.getIdTokenResult(true)
        setIsAdmin(Boolean(tokenResult.claims.admin))
      } catch (error) {
        setIsAdmin(false)
        setTokenError(error instanceof Error ? error.message : 'No fue posible validar permisos')
      } finally {
        setReady(true)
      }
    })

    return () => unsub()
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      user,
      email: user?.email ?? null,
      isAdmin,
      tokenError,
    }),
    [ready, user, isAdmin, tokenError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

