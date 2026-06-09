import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

type FirebaseEnv = {
  VITE_FIREBASE_API_KEY?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_FIREBASE_PROJECT_ID?: string
  VITE_FIREBASE_STORAGE_BUCKET?: string
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  VITE_FIREBASE_APP_ID?: string
}

function readEnv() {
  const env = import.meta.env as FirebaseEnv
  return {
    apiKey: env.VITE_FIREBASE_API_KEY?.trim() ?? '',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ?? '',
    projectId: env.VITE_FIREBASE_PROJECT_ID?.trim() ?? '',
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ?? '',
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? '',
    appId: env.VITE_FIREBASE_APP_ID?.trim() ?? '',
  }
}

function assertFirebaseConfig(cfg: ReturnType<typeof readEnv>) {
  const missing: string[] = []
  if (!cfg.apiKey) missing.push('VITE_FIREBASE_API_KEY')
  if (!cfg.authDomain) missing.push('VITE_FIREBASE_AUTH_DOMAIN')
  if (!cfg.projectId) missing.push('VITE_FIREBASE_PROJECT_ID')
  if (!cfg.storageBucket) missing.push('VITE_FIREBASE_STORAGE_BUCKET')
  if (!cfg.messagingSenderId) missing.push('VITE_FIREBASE_MESSAGING_SENDER_ID')
  if (!cfg.appId) missing.push('VITE_FIREBASE_APP_ID')

  if (missing.length) {
    throw new Error(`[Firebase Config] Faltan variables: ${missing.join(', ')}`)
  }

  // Firebase Web API keys usually start with "AIza" and have fixed length.
  if (!/^AIza[0-9A-Za-z_-]{35}$/.test(cfg.apiKey)) {
    throw new Error('[Firebase Config] VITE_FIREBASE_API_KEY tiene formato inválido.')
  }
}

const firebaseConfig = readEnv()
assertFirebaseConfig(firebaseConfig)

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)

