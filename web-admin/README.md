# VentasRancheras - Panel Web Admin

Panel Web Admin en React + Vite + TypeScript para uso online de admins/clientes internos, conectado a Firebase Auth + Firestore en tiempo real.

## Requisitos
- Node.js LTS
- Proyecto Firebase con Authentication (Email/Password) y Firestore
- Usuarios admin con custom claim `admin=true`

## Variables de entorno
1. Copia `.env.example` a `.env`
2. Completa los `VITE_FIREBASE_*`

## Desarrollo
```bash
npm install
npm run dev
```

## Build producción
```bash
npm run build
```

## Rutas implementadas
- `/login`
- `/` (Dashboard)
- `/orders` y `/orders/:id`
- `/clients` y `/clients/:id`
- `/receivables` y `/receivables/:id`
- `/vendor-locations` y `/vendor-locations/map` (placeholder fase 2)
- `/routes` y `/routes/:id`
- `/users`
- `/settings`

## Seguridad
- Validación en frontend de usuario autenticado + claim `admin`
- Reglas recomendadas en `firestore.rules`
- Script de claims: `scripts/set-admin-claim.mjs`

## Script custom claim admin
Instala dependencias y ejecuta:
```bash
npm run set-admin-claim -- --email admin@bsolutions.dev --serviceAccount C:\ruta\service-account.json
```

También puedes usar `GOOGLE_APPLICATION_CREDENTIALS` en vez de `--serviceAccount`.

## Despliegue WAMP
Ver guía completa en `DEPLOY_WAMP.md`.

## GPS de vendedores (web + Android)

- Colección principal: `vendor_locations` (y `driver_tracking` para telemetría).
- Campos canónicos en `vendor_locations`:
  - `uid` (string)
  - `lat` (number)
  - `lng` (number)
  - `updatedAt` (number en milisegundos Unix, igual que Android)
  - `location` (GeoPoint Firestore)
  - `geohash` (string, precisión ~7)
  - `formattedAddress` (string opcional)
- Compatibilidad:
  - Si llega `updatedAt` como `Timestamp`, en cliente web se normaliza a ms con `normalizeUpdatedAtMs`.
  - Se mantienen `lat/lng` para no romper pantallas que aún leen solo coordenadas directas.
