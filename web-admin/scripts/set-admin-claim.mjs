import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import admin from 'firebase-admin'

function getArg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`)
  if (index === -1) return fallback
  return process.argv[index + 1] ?? fallback
}

const email = getArg('email', 'admin@bsolutions.dev')
const serviceAccountPath = getArg('serviceAccount', process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '')

if (!serviceAccountPath) {
  console.error('Falta --serviceAccount o GOOGLE_APPLICATION_CREDENTIALS')
  process.exit(1)
}

const absolutePath = path.resolve(serviceAccountPath)
if (!fs.existsSync(absolutePath)) {
  console.error(`No existe el archivo de service account: ${absolutePath}`)
  process.exit(1)
}

const serviceAccount = JSON.parse(fs.readFileSync(absolutePath, 'utf8'))

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
})

const user = await admin.auth().getUserByEmail(email)
await admin.auth().setCustomUserClaims(user.uid, { admin: true })

console.log(`Claim admin=true asignado a ${email} (uid: ${user.uid})`)

