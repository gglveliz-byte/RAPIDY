# Push / FCM — Frente 7 (producción)

**Archivos de este frente:** `server/lib/firebase.ts`, `server/events.ts`,
`src/hooks/usePushNotifications.ts`, este documento.
**Alcance:** push nativo Android/iOS vía Capacitor + Firebase Admin. El push web del panel de administración requiere activar Web Push; no cubre las
PWA de cliente, comercio y repartidor (ver §8).

---

## 1. Auditoría inicial y cambios aplicados

| Punto | Hallazgo | Acción |
|---|---|---|
| Inicialización | `initialized` solo se marcaba en éxito; un fallo se reintentaba (y logueaba) en cada evento. | Estado único `pending/ready/disabled`; se intenta una vez por proceso. |
| Sin credenciales | `applicationDefault()` se intentaba siempre, incluso en Render sin ADC (metadata lookup). | Sin `FIREBASE_SERVICE_ACCOUNT_JSON` ni fuente ADC explícita, se desactiva de inmediato con log seguro. |
| Payload `data` | `events.ts` enviaba números (`orderId`); FCM exige strings y el envío fallaba en silencio. | Serialización a string, descarte de `null/undefined` y claves reservadas, tope de 1024 chars por valor. |
| Errores | Se logueaba el objeto de error completo (riesgo de parámetros/token). | Solo se loguea el `code` de FCM. Nunca el token ni la credencial. |
| Token inválido | No se limpiaba `fcm_token`; el envío fallaba para siempre. | Resultado tipado `invalid-token` y limpieza en `events.ts` solo para códigos definitivos. |
| SSE | El push se dispara después de SSE con `.catch()`. | Se mantiene; los fallos de push/DB nunca afectan al `emit` ni al stream. |
| Hook nativo | `register()` se llamaba antes de adjuntar `registration` (race: se podía perder el token). | Listeners primero, `register()` al final. |
| Hook nativo | `removeAllListeners()` podía borrar listeners de otros consumidores. | Se guardan y eliminan solo los handles propios, con guarda de cancelación. |
| Logs cliente | Se imprimía `token.value` completo. | Ya no se imprime el token. |

---

## 2. Flujo

```
emit(channel, data)
  ├─ SSE a listeners conectados (siempre, primero)
  └─ handlePushNotification() fire-and-forget
       ├─ commerce:<id>  new_order        → users.fcm_token (merchantUserId)
       ├─ driver:<id>    new_available | order_assigned → drivers.fcm_token
       └─ order:<id>     status_update | chat_message | commerce_ready
                                          → customers.fcm_token
```

Deduplicación en memoria: 15 s por evento (5 s en chat). Límite de 5.000 claves
con poda automática. Es por proceso: con varias instancias pueden salir pushes
duplicados; es aceptable porque el cliente también recibe SSE.

`sendPushNotification()` devuelve:

- `{ status: "sent", messageId }`
- `{ status: "skipped", reason: "no-token" | "not-configured" }`
- `{ status: "invalid-token", code }`
- `{ status: "error", code }`

---

## 3. Credenciales necesarias

### Servidor (Render/Vercel/Docker)

- **Recomendada:** `FIREBASE_SERVICE_ACCOUNT_JSON` con el JSON completo del
  service account en **una sola línea**. Debe contener `project_id`,
  `client_email` y `private_key`. Es un secreto: nunca se commitea.
- **Alternativa ADC:** `GOOGLE_APPLICATION_CREDENTIALS=/ruta/fuera-del-repo/sa.json`
  (o `GCLOUD_PROJECT`/`GOOGLE_CLOUD_PROJECT` en un entorno GCP real).
- Si no hay ninguna fuente, el push queda deshabilitado (no-op). No se inventan
  credenciales; `.env.example` ya trae los placeholders.

Rotación: crear nueva clave en Firebase Console → actualizar la variable →
reiniciar el proceso (la inicialización es perezosa y única). No requiere
migraciones ni cambios de BD.

### Android

- `android/app/google-services.json` debe existir y pertenecer **al mismo
  proyecto** que el service account del servidor (ya existe en el repo; no
  commitear credenciales nuevas sin revisar `.gitignore`).
- El plugin `com.google.gms.google-services` debe estar aplicado en Gradle y el
  `applicationId` debe coincidir con el registrado en Firebase.
- Android 13+: permiso runtime `POST_NOTIFICATIONS` (lo pide el plugin).

### iOS

- `GoogleService-Info.plist` agregado al target en Xcode.
- Capability **Push Notifications** + **Background Modes → Remote notifications**.
- Clave APNs `.p8` (Key ID + Team ID) subida en Firebase Console.
- Perfil de aprovisionamiento con el entitlement `aps-environment`.

---

## 4. Sin configuración: comportamiento seguro

- Primer envío → `initFirebase()` detecta ausencia/JSON inválido/credencial
  incompleta → `[Push] Deshabilitado: <motivo>. La app continúa sin
  notificaciones.`
- Todos los envíos posteriores devuelven `skipped` sin reintentar ni ensuciar
  logs. El servidor, el SSE, los pedidos y el chat siguen funcionando.
- Para reactivar: cargar la variable y reiniciar el proceso.
- Si Firebase está configurado pero FCM falla (red, cuota, credencial revocada),
  se registra solo `[Push] Error de envío (<code>)` y el flujo de negocio
  continúa. No se borra el token salvo que el código sea definitivo.

---

## 5. Tokens inválidos y logout

Códigos que limpian `fcm_token`:

- `messaging/registration-token-not-registered`
- `messaging/invalid-registration-token`

La limpieza es **race-safe**: `UPDATE ... WHERE id = ? AND fcm_token = ?`. Si el
usuario registró un token nuevo mientras el envío estaba en vuelo, no se pisa.
Un error genérico (credencial, red, payload) **no** borra el token. La limpieza
corre dentro de `clearInvalidToken()` con `try/catch`; un fallo de BD solo deja
un log y jamás rompe el SSE.

| Rol | Logout | ¿Limpia token? |
|---|---|---|
| Cliente | `customer.logout` (y `deleteAccount`) | Sí, en servidor. |
| Repartidor | `driver.logoutSession` y `login.logout scope=driver` | Sí, en servidor. |
| Comercio | `commerce.unregisterDeviceToken` en `CommerceLayout`/`Profile`, luego `login.logout` | Sí, pero depende del cliente. |
| Admin | No usa push nativo | N/A. |

**Deuda detectada (archivo no asignado, no editado):**
`server/login-router.ts` no pone `fcmToken: null` al cerrar sesión de merchant.
Si el logout se hace por otra vía (expiración, otra pestaña, llamada directa a
`login.logout scope=merchant`), el token queda huérfano hasta el siguiente
registro. Recomendación: agregar `fcmToken: null` allí.

**Limitación:** hay un solo `fcm_token` por cuenta. El último dispositivo que
inicia sesión gana; no hay soporte multi-dispositivo. Además, al registrarse un
token no se borra de otras cuentas del mismo dispositivo (otro usuario podría
recibir un push ajeno hasta que cierre sesión). Requiere cambios en
`customer-router.ts`, `driver-router.ts` y `commerce-router.ts` (no asignados).

---

## 6. Permiso y registro en el cliente

`usePushNotifications(role, enabled)`:

- Solo actúa si `enabled` (sesión validada), `Capacitor.isNativePlatform()` y el
  rol es `customer`, `driver` o `merchant`. `admin` queda excluido.
- Android: crea el canal `default_channel` (sonido, vibración, importancia 5).
- Permiso: `checkPermissions()`; si es `prompt`, `requestPermissions()`. Si se
  deniega, no registra y no rompe la app. En web/PWA no se pide permiso porque
  no hay handler de push web.
- Adjunta `registration`, `registrationError`, `pushNotificationReceived` y
  `pushNotificationActionPerformed` **antes** de `register()`.
- El token se envía a `customer.registerDeviceToken`,
  `driver.registerDeviceToken` o `commerce.registerDeviceToken` según el rol.
- Al desmontar se eliminan solo los listeners propios.
- En primer plano muestra un toast. El toque en una notificación nativa abre la ruta del rol: seguimiento/chat del cliente, pedido/chat del repartidor o lista de pedidos del comercio. Validar estos destinos en el dispositivo; el comercio no va al pedido individual.

---

## 7. Service worker

- `public/sw.js` es **solo caché PWA** de assets estáticos. No intercepta
  `/api/`, `/events/` ni navegaciones HTML, por lo que **no afecta al SSE**.
- El push nativo de Capacitor **no usa** `public/sw.js`: Android usa el servicio
  de FCM y iOS APNs.
- No existe `firebase-messaging-sw.js`; no se debe registrar uno vacío porque
  rompería el push web futuro.

---

## 8. Push web del panel de administración

El service worker de RAPIDY también recibe Web Push del panel de administración.
No usa Firebase en la web ni registra un segundo service worker. Configurar
`WEB_PUSH_VAPID_SUBJECT`, `WEB_PUSH_VAPID_PUBLIC_KEY` y
`WEB_PUSH_VAPID_PRIVATE_KEY` en el entorno autorizado y habilitar **Notificaciones**
desde el panel en un navegador compatible. Conservar las claves entre despliegues;
al rotarlas habrá que renovar suscripciones.

Crear pedidos ficticios en efectivo y transferencia para verificar recepción con
el panel abierto, la pestaña cerrada y el navegador cerrado, por separado. La
última prueba depende del sistema operativo y del navegador. Verificar el
destino al tocar, la ausencia de detalles sensibles y el efecto de revocar
permisos. Sin Web Push, el SSE sigue avisando cuando el panel está abierto.

---

## 9. Pruebas en dispositivo (pendientes de ejecución física)

Precondiciones: build nativo con `google-services.json`/`GoogleService-Info.plist`,
servidor con `FIREBASE_SERVICE_ACCOUNT_JSON`, usuario de prueba por rol.
`capacitor.config.json` apunta a producción por defecto. Para el piloto, usar
una copia con la URL HTTPS de staging y un proyecto Firebase separado; no cargar
cuentas, pedidos ni credenciales de producción en esa prueba.

1. **Android 13+**: instalar, iniciar sesión como cliente → aceptar permiso →
   confirmar fila con `fcm_token` no nulo (sin imprimirlo en logs).
2. **Background**: minimizar la app; crear pedido/chat desde otro rol → llega la
   notificación con sonido del canal.
3. **Pantalla bloqueada y salida desde Recientes**: probarlas por separado con
   permiso habilitado. Verificar recepción, sonido y destino al tocar; no
   confundir ninguna con **Ajustes → Forzar detención**. Con detención forzada
   no se espera entrega hasta que el usuario reabra la app; después, probar
   con un nuevo evento. [Estado detenido de Android](https://developer.android.com/about/versions/15/behavior-changes-all#stopped-state).
4. **Primer plano**: evento con app abierta → toast, sin duplicar.
5. **Repartidor**: `new_available` y `order_assigned`; **Comercio**: `new_order`.
6. **Logout**: cliente/repartidor → `fcm_token` queda `NULL`; comercio → idem vía
   `unregisterDeviceToken`.
7. **Token inválido**: sembrar un token basura en la cuenta, disparar evento →
   log `[Push] Token inválido (messaging/registration-token-not-registered)` y
   `fcm_token` vuelve a `NULL`; el SSE del pedido sigue llegando.
8. **Sin credenciales**: arrancar sin `FIREBASE_SERVICE_ACCOUNT_JSON` → un solo
   log `[Push] Deshabilitado...`; login, pedidos y SSE funcionan.
9. **iOS**: misma matriz + APNs; verificar permiso y token en primer plano,
   background y frío.
10. **Regresión web**: no aparece prompt de notificaciones; SSE y caché siguen
    funcionando.

Verificación estática de este frente: `npx tsc -b` sin errores y
`npx eslint server/lib/firebase.ts server/events.ts
src/hooks/usePushNotifications.ts` sin errores (quedan 3 warnings históricos de
`any` en `events.ts`).

---

## 10. Plan de caída / rollback

- **Sin credenciales o credencial inválida:** push no-op automático; no hay
  caída de la app. Único log de aviso al primer envío.
- **FCM caído o cuota excedida:** los envíos fallan con `[Push] Error de envío
  (<code>)`; SSE sigue siendo el canal primario dentro de la app. No hay
  reintentos ni cola (decisión consciente para no bloquear pedidos).
- **Token masivamente inválido:** se limpian solo los códigos definitivos; si se
  detecta una tasa anómala, revisar primero que el service account sea del mismo
  proyecto que `google-services.json` antes de tocar datos.
- **Rollback de código:** revertir `server/lib/firebase.ts` y `server/events.ts`
  no requiere migraciones. Para desactivar push sin rollback: quitar
  `FIREBASE_SERVICE_ACCOUNT_JSON` y reiniciar.
- **Monitoreo sugerido:** alerta si `[Push] Error de envío` supera un umbral o si
  `[Push] Deshabilitado` aparece en producción; nunca incluir tokens en logs.

---

## 11. Pendientes en archivos compartidos (documentados, no editados)

1. `server/login-router.ts`: `fcmToken: null` en logout de merchant.
2. `server/{customer,driver,commerce}-router.ts`: al registrar un token, borrarlo
   de otras cuentas del mismo dispositivo (requiere tabla de dispositivos o
   `UPDATE ... WHERE fcm_token = ?`).
3. Soporte multi-dispositivo (tabla `device_tokens` con `user_id`, `role`,
   `token`, `platform`, `updated_at`).
4. Push web para las PWA que no son de administración (fuera del alcance actual).
5. Validar los destinos y la recepción real del push nativo, en instalación nueva y actualización; falta abrir el pedido individual desde el aviso al comercio.
6. Observabilidad centralizada para tasas de entrega/fallo.
### Android: canal sonoro versionado

La APK nueva crea `rapidy_alerts_v2` con un sonido original incluido y
vibración. La web embebida solo anuncia esta capacidad al registrar el
token si Android confirma que el canal existe. Las APK anteriores y los
tokens aún no renovados siguen usando `default_channel`; abrir la APK
nueva con la sesión iniciada refresca el registro. La configuración de
sonido, permiso, volumen y No molestar sigue bajo control de Android.

El token conserva la capacidad en la misma columna, y Firebase recibe
solo el token original. Para revertir el comportamiento, mantener la
decodificación de registros ya actualizados al volver a enviar por el
canal anterior; no revertir a un backend sin decodificador mientras
existan registros v2. El canal nativo y Web Push de Admin se configuran por separado.

El aviso de chat notifica al destinatario cliente/repartidor asignado,
sin texto del mensaje en la pantalla bloqueada.
## Web Push de Administradores (opt-in)

1. Aplica la migración aditiva `0015_admin_web_push` antes de habilitar VAPID.
2. Genera el par de claves VAPID una sola vez (`npx web-push generate-vapid-keys`) y
   guarda `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY` y
   `WEB_PUSH_VAPID_SUBJECT` (`mailto:` de soporte real) en el servidor.
3. En HTTPS, entra como Admin y toca **Activar avisos web**. Cierra la pestaña,
   sin cerrar sesión, y crea en QA un pedido en efectivo y una transferencia;
   vuelve a subir el comprobante de la transferencia cuando el flujo lo permita.
   El aviso debe aparecer sin datos de cliente y llevar a **Pedidos** al tocarlo.
4. Repite tras **Desactivar avisos web** y tras cerrar sesión: no deben aparecer
   avisos nuevos. La suscripción caduca a los 30 días y puede reactivarse
   desde el panel. En navegadores sin soporte la opción no aparece.
5. Conserva las claves entre despliegues; si rotas el par, desactiva/activa para
   suscribir el navegador con la nueva clave.

No se puede controlar el volumen del aviso Web Push: depende del navegador y del
sistema operativo. Cerrar la pestaña no equivale a terminar el navegador ni a
revocar permisos. Las alertas de esta sección no dependen del WebView Android.
El worker conserva su política previa de caché de estáticos.
