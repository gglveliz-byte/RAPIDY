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
