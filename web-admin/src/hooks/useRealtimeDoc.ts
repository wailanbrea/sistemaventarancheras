import { doc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../firebase'

export function useRealtimeDoc<T>(path: [string, string], defaults: T) {
  const [data, setData] = useState<T>(defaults)
  const [exists, setExists] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const [collectionName, docId] = path
    const unsub = onSnapshot(
      doc(db, collectionName, docId),
      (snap) => {
        setExists(snap.exists())
        if (snap.exists()) setData({ ...defaults, ...(snap.data() as Partial<T>) })
        setLoading(false)
      },
      (e) => {
        setError(e.message)
        setLoading(false)
      },
    )
    return () => unsub()
  }, [path, defaults])

  return { data, exists, loading, error }
}

