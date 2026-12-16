# Cobertura y cierres de RAPIDY

- Admin → Configuración → Sectores y clima. Marca dos esquinas de un rectángulo, configura el horario diario (continental: `America/Guayaquil`) y activa la regla cuando esté lista.
- El bloqueo aplica **solo al destino de pedidos nuevos**. No cambia horarios del comercio ni cancela pedidos existentes. Fuera de los rectángulos se mantiene la cobertura previa; en solapamientos gana el bloqueo. Abrir y cerrar a la misma hora significa 24 horas. Se admiten horarios que cruzan medianoche.
- Para un cierre por clima, configura la hora final de Ecuador continental y un motivo interno. Al llegar la hora, recupera su horario normal, sin tarea programada.
- Con algún sector activo el cliente tiene que confirmar un punto en el mapa (o usar GPS) antes de ordenar. Ese pin sirve para cobertura, precio cuando se activa la tarifa por distancia, y navegación del repartidor. No es suficiente la dirección en texto.
- Aplica la migración aditiva `0016_chat_media_and_delivery_point` antes de lanzar el código. Las coordenadas de los pedidos anteriores permanecen nulas y se sigue usando su dirección registrada. No activar sectores ni modo tarifa por km hasta verificar móvil y checkout en un entorno de prueba.
- La cobertura es por punto de entrega, no por tramo de ruta, recogida ni una frontera general del área de operación.
