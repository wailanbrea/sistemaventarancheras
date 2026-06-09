# Clientes Web + Móvil (Contrato Unificado)

## Campos obligatorios (alineados a formularios físicos)
- `businessName` (Nombre del negocio)
- `rnc` (RNC / Cédula)
- `phone` (Teléfono)
- `address` (Dirección)

## Campos recomendados
- `name` (Nombre del cliente/contacto)
- `contactName`
- `email`
- `mobile`
- `zone`
- `businessType` (`colmado|minimarket|almacen|liquor_store|otro`)
- `paymentTerms` (`efectivo|transferencia|credito|consignacion`)
- `paymentMethodDefault` (`efectivo|transferencia|credito`)
- `creditLimit` (número)
- `daysToPay` (número)
- `consignmentDaysDefault` (número, default 10)
- `geo.lat`, `geo.lng` (ubicación GPS del cliente)

## Colección Firestore
- Colección: `clients`
- Documento ID: UUID del cliente

### Ejemplo
```json
{
  "uuid": "CLI-0010",
  "name": "Juan Pérez",
  "contactName": "Juan Pérez",
  "businessName": "Colmado El Sol",
  "rnc": "123456789",
  "email": "cliente@correo.com",
  "phone": "809-000-0000",
  "mobile": "829-000-0000",
  "address": "Santo Domingo",
  "zone": "Distrito Nacional",
  "businessType": "colmado",
  "paymentTerms": "credito",
  "paymentMethodDefault": "efectivo",
  "creditLimit": 5000,
  "daysToPay": 10,
  "consignmentDaysDefault": 10,
  "geo": { "lat": 18.4861, "lng": -69.9312 },
  "createdAt": 1714512000000,
  "updatedAt": 1714512000000
}
```

## Reglas móviles
- Si no hay `geo`, mostrar “Sin ubicación”.
- Si el vendedor agrega cliente, permitir escoger ubicación en mapa y guardar `geo.lat/lng`.
- Validar obligatorios antes de guardar.
