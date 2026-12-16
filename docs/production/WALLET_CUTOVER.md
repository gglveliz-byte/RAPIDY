# Diseño pendiente: retiros y deuda por efectivo

No habilitar con el saldo histórico ni marcar pagos automáticamente. En esta
rama no cambia ninguna regla de saldo, liquidación ni pedidos asignables.

## Evidencia en el flujo actual
- `server/admin/orders-router.ts` alterna `driverSettled` con bloqueo de fila. No conserva monto, fecha ni comprobante de pago.
- Los caminos de entrega del repartidor y de Admin generan `driver_earnings` de entrega para ambos métodos de pago. El total devuelto por `driver.getProfile` es bruto histórico, no un saldo retirable.
- El resumen de Admin separa el importe del comercio del importe de envío. Para deuda por efectivo, hoy muestra la proporción de RAPIDY sobre el envío, no el efectivo de los productos. Hay que aclarar quién conserva/envía ese efectivo antes de cambiarlo.

## Invariantes de implementación
- Dos movimientos contables distintos, en centavos USD. Transferencia: saldo a favor elegible del repartidor. Efectivo: deuda a RAPIDY, sin compensación automática. Registrar en la transacción de entrega una sola vez por pedido y tipo. Bonos con clave única campaña/pedido; sin retroactividad ni acumulación no aprobada.
- Retiros: reservar saldo con bloqueo transaccional, rechazo libera la reserva. Admin paga por fuera, registra monto y referencia única, añade comprobante privado y confirma una sola vez. Conservar recibo e historial por repartidor. Importe del saldo = créditos elegibles menos reservas y pagos.
- Efectivo: presentar cuenta receptora configurada por Admin, aceptar comprobante de depósito, disminuir deuda solo tras confirmación. Configurar corte diario en hora de Ecuador y/o umbral con plazo; bloquear únicamente nuevas asignaciones (tanto autoservicio como Admin) al vencer; permitir completar pedidos activos, depositar y revisar saldos. Congelar retiros cuando corresponda sin mover fondos de forma implícita.
- Avisos de cobranza deduplicados por repartidor y periodo. Nunca llamar a un proveedor externo desde la transacción contable. Cuenta bancaria y comprobantes accesibles solo por roles e identidades autorizados.
- Separar las órdenes anteriores por fecha y conciliar con comprobantes antes de importar saldos de apertura. No inferir pagos reales de un booleano; desactivar liquidación heredada para pedidos ya migrados. Probar concurrencia, repetición de confirmaciones, rechazo y corte de medianoche en una base aislada antes de habilitar. No eliminar el historial contable por baja de usuario.
