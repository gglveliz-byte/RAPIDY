# Tarifa de entrega por ruta

El valor fijo de RAPIDY sigue como predeterminado. Para activar por kilómetros,
configura en el servidor la variable secreta `GOOGLE_ROUTES_API_KEY` con acceso
restringido a [Routes API](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes),
y revisa cuotas y costos del proveedor antes de activar. En Administración →
Configuración → Financiero cambia a «Kilómetros por calle» y define USD/km.

- El cliente marca y revisa un punto de entrega en el mapa o usa GPS.
- Google Routes calcula distancia por calles transitables en modo automóvil,
  sin tráfico ni tramo desde la ubicación del repartidor. Si hay varios
  comercios, se visitan una vez en orden ascendente por ID de comercio.
- El servidor calcula metros × tarifa y redondea una sola vez a centavos.
  Si cambia el total entre cotizar y confirmar, el pedido no se registra:
  debe revisarse y aceptarse el nuevo total.
- El destino que el repartidor sigue debe ser el pin guardado por el servidor;
  la etiqueta de dirección es informativa. Para locales sin latitud/longitud
  configurada o cuando no hay ruta, no se inventa un precio. No hay sustitución
  silenciosa por la tarifa fija.
- Cada cotización/reconfirmación puede consumir una llamada del proveedor.
  Hay un límite local por cliente; fija también cuotas en el proyecto de Google
  si la API se habilita. No se incluyen números de teléfono ni nombres en la
  consulta de rutas, solo los puntos geográficos.
- Volver a «Precio fijo» solo afecta nuevas cotizaciones. Los pedidos guardan
  su importe de envío y total, que no se recalculan.
