# Puesta en marcha: retiros y deuda por efectivo

No habilitar con el saldo histórico ni marcar pagos automáticamente. El módulo se despliega apagado; no habilitarlo hasta concluir el piloto.
Probar exclusivamente con datos ficticios fuera de producción.

## Evidencia en el flujo original
- `server/admin/orders-router.ts` alterna `driverSettled` con bloqueo de fila. No conserva monto, fecha ni comprobante de pago.
- Los caminos de entrega del repartidor y de Admin generan `driver_earnings` de entrega para ambos métodos de pago. El total devuelto por `driver.getProfile` es bruto histórico, no un saldo retirable.
- El resumen de Admin separa el importe del comercio del importe de envío. Para deuda por efectivo, hoy muestra la proporción de RAPIDY sobre el envío, no el efectivo de los productos. Hay que aclarar quién conserva/envía ese efectivo antes de cambiarlo.

## Invariantes de implementación
- Dos movimientos contables distintos, en centavos USD. Transferencia: saldo a favor elegible del repartidor. Efectivo: deuda a RAPIDY, sin compensación automática. Registrar en la transacción de entrega una sola vez por pedido y tipo. Bonos con clave única campaña/pedido; sin retroactividad ni acumulación no aprobada.
- Retiros: reservar saldo con bloqueo transaccional, rechazo libera la reserva. Admin paga por fuera, registra monto y referencia única, añade comprobante privado y confirma una sola vez. Conservar recibo e historial por repartidor. Importe del saldo = créditos elegibles menos reservas y pagos.
- Efectivo: presentar cuenta receptora configurada por Admin, aceptar comprobante de depósito, disminuir deuda solo tras confirmación. Configurar corte diario en hora de Ecuador y/o umbral con plazo; bloquear únicamente nuevas asignaciones (tanto autoservicio como Admin) al vencer; permitir completar pedidos activos, depositar y revisar saldos. Congelar retiros cuando corresponda sin mover fondos de forma implícita.
- Avisos de cobranza deduplicados por repartidor y periodo. Nunca llamar a un proveedor externo desde la transacción contable. Cuenta bancaria y comprobantes accesibles solo por roles e identidades autorizados.
- Separar las órdenes anteriores por fecha y conciliar con comprobantes antes de importar saldos de apertura. No inferir pagos reales de un booleano; desactivar liquidación heredada para pedidos ya migrados. Probar concurrencia, repetición de confirmaciones, rechazo y corte de medianoche en una base aislada antes de habilitar. No eliminar el historial contable por baja de usuario.

## Puertas de salida

1. Confirmar que el repositorio, la rama y la base corresponden a RAPIDY y no a
   otra app. En Render, un cambio a la rama de producción puede iniciar el
   despliegue automáticamente. No mezclar primero para comprobar después.
2. En una conexión autorizada, ejecutar `node scripts/db-migrate-check.mjs --db`
   antes de aplicar cambios. Si el historial no coincide, resolver la diferencia
   antes de proceder; nunca borrar ni recrear tablas de producción. Verificar
   respaldo restaurable y conocer el estado de las migraciones históricas.
3. En una base aislada con el mismo historial y datos ficticios, aplicar
   `npm run db:migrate` y verificar con
   `node scripts/db-migrate-check.mjs --db --expect-current`. Un arranque que
   solo devuelva HTTP 200 en `/api/health` no demuestra que el esquema esté listo.
4. Probar la versión candidata en un entorno separado. Con las mejoras
   desactivadas, comprobar acceso, pedidos y liquidación heredada. Luego habilitar
   la billetera solo allí y probar transferencia, retiro, comprobante, deuda,
   mora, bloqueo de pedido nuevo y desbloqueo. Ningún paso debe transferir dinero.
5. Confirmar por separado las reglas de efectivo de mercadería y de distancia
   para pedidos con varios comercios; validar Firebase con un Android físico
   con la nueva compilación, Web Push desde el navegador de administración y
   Google Routes con una ruta de prueba. Desactivar canales externos no validados.
6. Primero desplegar sin activaciones financieras ni avisos nuevos. El
   contenedor ejecuta el chequeo de socios y luego aplica únicamente el SQL
   pendiente de este release, antes de exponer el puerto HTTP. El runner usa
   una transacción, bloqueo asesor, tiempos de espera y hashes del journal;
   ante error revierte el lote y no inicia la aplicación. No importa datos,
   no crea cuentas demo y no modifica registros históricos. Con datos reales,
   verificar el respaldo antes de desplegar.
7. Si la base tiene un journal canónico completo hasta 0013, el runner usa
   ese journal. Para la instalación histórica sin journal completo o con hashes antiguos distintos, registra
   solo 0014 en adelante en `public.rapidy_release_migrations`. No ejecutar
   `db:migrate`, `db:push` ni crear entradas históricas en esa instalación
   sin reconciliar primero el esquema y ambos historiales. Los conflictos sobre
   migraciones 0014+ siguen siendo bloqueantes; no se reparan automáticamente.
8. Verificar el log `[release-schema] listo` y los flujos existentes, no solo
   HTTP 200. Activar por separado y solo después de validar reglas y piloto.

El arranque no crea cuentas de demo en producción. Revisar las cuentas de demo
existentes y rotar o desactivar su acceso antes de operar con datos reales, sin
borrar datos de prueba sin autorización. El piloto crea solo el admin ficticio
configurado. Ejecutar `node scripts/qa-release-pilot.mjs` apuntando a loopback.

La regresión financiera se ejecuta con `node scripts/production-finance-smoke.mjs`
contra una API local en desarrollo y una base descartable `rapidy_finance_qa`,
con dos comercios ficticios abiertos y sin clave de NeuroAPI. Incluye cotización,
entrega y liquidación, y aprobación, rechazo y reenvío de comprobantes. No usarla
contra producción.
