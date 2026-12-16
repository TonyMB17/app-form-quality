# Prueba del menú de descarga

Ejecutar npm run test:browser con Chromium instalado por npx playwright install chromium.
En Windows también se puede usar Edge: establecer BROWSER_CHANNEL=msedge antes de ejecutar el comando.

El servidor temporal usa el puerto local 5199 y monta los componentes reales con los estilos de la aplicación. Las respuestas de descarga son simuladas: no requiere cuentas ni consulta producción.
Comprueba escritorio (1280 px), móvil (390 px), teclado, cierre exterior/Escape, bloqueo de clics repetidos, colores de texto, alertas de éxito/error/advertencia y posición estable del botón.
Las pruebas PHP de TableroTest verifican el archivo XLSX real y los permisos.

Para el tablero, ejecutar `npm run build` y después `npm run test:dashboard` con el mismo navegador. La prueba usa el puerto 5198 con respuestas simuladas de Inertia y los archivos compilados del proyecto.
