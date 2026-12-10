# Registro de socios RAPIDY

La portada conserva los accesos de cliente y el ingreso profesional. Desde
`/socios?tipo=negocio` o `/socios?tipo=repartidor` se crea una solicitud, no una
cuenta. El folio permite consultar solo el estado; no lista datos de la persona.

- Negocio: responsable, WhatsApp, ciudad/zona, nombre, categoría, correo de
  ingreso, dirección y contraseña.
- Repartidor: nombre, WhatsApp, zona, vehículo y contraseña; se pide placa solo
  para moto o auto. No se solicitan documentos en el formulario público.
- Admin revisa la bandeja **Solicitudes**. Antes de aprobar confirma el control
  de los datos de acceso (y los requisitos del repartidor). Rechazar no crea
  una cuenta. La revisión se registra y no se puede procesar dos veces.
- Las credenciales no se muestran en el panel. Se elimina el hash de la
  solicitud al cerrarla. No se envían mensajes automáticamente.
- Al aprobar, el negocio obtiene su acceso, pero queda cerrado y pendiente
  de publicar desde Admin. El repartidor entra inicialmente desconectado.

En Render, el arranque comprueba y aplica solo `0012_partner_applications.sql`
si falta la tabla. No reejecuta cambios históricos ni modifica datos existentes.
En una base local nueva, también se puede aplicar con las migraciones normales.

## Foto y ubicación de la solicitud

La portada muestra un solo acceso «Trabaja con nosotros». La persona elige su
tipo de solicitud antes de ver el formulario. Para negocios se solicita foto
del frente y dirección, que se puede sugerir con GPS del navegador; el punto
puede leerse de un enlace completo de Google Maps o de coordenadas escritas.
No se resuelven enlaces cortos ni se contrata una API de Google. El solicitante
debe confirmar la dirección y el punto, y Admin puede verificarlo antes de abrir.

Para moto o auto se pide placa, tipo de licencia y una foto de la licencia. Para
bicicleta no se solicitan esos datos. Las fotos se recomprimen sin metadatos
originales, se cifran y solo las ve Admin mientras revisa. No se publican en el
catálogo ni se copian al perfil del socio. Mantén el secreto existente; una
rotación requiere preservar acceso a fotos pendientes o volver a solicitarlas.

Admin registra el retiro por folio una vez confirmado el contacto. Al aprobar,
rechazar o retirar se elimina la foto de la tabla activa y la credencial
temporal de la solicitud. El expediente cerrado vence a los 30 días; la cuenta
de un socio aprobado no se elimina. La tarea de limpieza arranca con el
servicio y revisa cada hora. No altera solicitudes pendientes. Las copias de
seguridad siguen el ciclo de rotación que administra RAPIDY.
