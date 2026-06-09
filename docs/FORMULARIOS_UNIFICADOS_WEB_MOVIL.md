# Formularios Unificados (Web + Móvil)

## 1) Fuentes analizadas
- `Orden_Pedidos_Aqualit.docx`
- `FORMULARIO DE VENTA A CONSIGNACIÓN.docx`

## 2) Problemas detectados en formularios actuales
- Campos repetidos y sin validación uniforme.
- Varios campos abiertos (texto libre) donde deben ser opciones controladas.
- Formato papel pensado para impresión, no para captura digital eficiente.
- Falta trazabilidad técnica consistente (IDs, timestamps, firma, estado).

## 3) Modelo depurado recomendado
Se unificó en dos contratos:
- `UnifiedOrderForm` (pedido normal)
- `ConsignmentForm` (consignación)

Definidos en:
- `web-admin/src/lib/businessForms.ts`

## 4) Campos finales (pedido normal)
- Cabecera: `orderNumber`, `createdAt`, `sellerUid`, `sellerName`, `zone`
- Cliente: `name`, `businessName`, `rnc`, `phone`, `mobile`, `email`, `address`
- Tipo negocio: `colmado|minimarket|almacen|liquor_store|otro`
- Líneas: `productId`, `sku`, `productName`, `quantity`, `unitPrice`, `subtotal`
- Totales: `subtotal`, `tax`, `total`
- Pago: `efectivo|transferencia|credito`, `bankName`, `bankAccount`
- Despacho: `inmediata|programada`, `deliveryDate`
- Ejecución en punto: `productCold`, `productVisible`, `popMaterial`, `notes`
- Observaciones y firmas

## 5) Campos finales (consignación)
- Cabecera: `docNumber`, `createdAt`, `termDays` (default recomendado: 10)
- Consignante y consignatario (contacto completo)
- Líneas de productos (cantidad/precio/subtotal)
- `totalMerchandise`
- Método de pago y `dueDate`
- Condiciones aceptadas:
  - conserva propiedad del consignante
  - devuelve no vendido en fecha límite
  - compromiso de cuidado
  - cargo por pérdida/daño
- Observaciones y firmas

## 6) Reglas de validación mínimas
- Sin vendedor no se guarda.
- Sin cliente no se guarda.
- Sin productos no se guarda.
- Cantidad > 0 en cada línea.
- Si despacho programado => fecha obligatoria.
- En consignación: plazo y fecha límite obligatorios.

## 7) Requisitos UI Web y Móvil
- Mismo orden de secciones y mismos nombres de campo.
- Selects/chips para opciones controladas.
- Cálculo de subtotales/totales en vivo.
- Guardado en borrador.
- Confirmación final con firma digital (nombre + timestamp mínimo).
- Generación PDF con plantilla profesional A4.

## 8) Requisitos de datos para sincronización
- Reusar IDs existentes de cliente, vendedor y producto.
- Guardar `createdAt/updatedAt` unix ms.
- Guardar `uuid/orderNumber/docNumber`.
- Sin campos duplicados entre web y móvil.

## 9) Estado
Contrato y validaciones base implementadas:
- `web-admin/src/lib/businessForms.ts`
