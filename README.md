# Taller Roma

Sistema de gestión de clientes, vehículos, órdenes de trabajo, repuestos y presupuestos. El taller puede operar sin Internet si Node y PostgreSQL están instalados en su red local. Para acceso remoto, configuración HTTPS, respaldo y entrega al cliente, seguí la [guía de despliegue](docs/DEPLOY.md).

## Arranque local

1. Instalá Node.js 24 y ejecutá `npm ci`.
2. En PostgreSQL, creá la base `taller_roma` con el rol propietario `taller_roma_app`. Conectate como ese rol y aplicá `database/schema.sql` y después `database/seed.sql`. El esquema se aplica a una base nueva; no lo ejecutes de nuevo sobre una base existente.
3. Copiá `.env.example` a `.env`, completá la contraseña de PostgreSQL y definí un `SESSION_SECRET` propio. No subas `.env`.
4. Ejecutá `node backend/scripts/crear-admin.js` en una terminal interactiva, luego `npm start`. Entrá a `http://127.0.0.1:3002/login`. `GET /prueba-servidor` confirma que el proceso responde.

## Deploy y almacenamiento

- Usá el `PORT` del proveedor y `HOST=0.0.0.0` cuando el hosting necesite alcanzar el proceso desde fuera del contenedor. En producción, configurá HTTPS y `NODE_ENV=production`.
- Si un proxy HTTPS termina TLS antes de Node, configurá `TRUST_PROXY` únicamente con las IP o redes exactas del proxy confiable (por ejemplo `loopback` para un proxy local). El proxy debe sobrescribir las cabeceras reenviadas y el proceso no debe quedar accesible directamente desde Internet. Dejá esta opción vacía si no hay proxy confiable. [Configuración de proxies en Express](https://expressjs.com/en/guide/behind-proxies/).
- Montá un **volumen persistente** con permisos de escritura para el proceso y configurá `STORAGE_DIR` con su ruta absoluta, fuera de `frontend/`. Se crean `productos/` y `reparaciones/` por separado. Solo las imágenes de productos se sirven en `/imgs/productos/`; la evidencia de reparaciones mantiene el acceso exclusivo para administradores. Una ruta configurada no garantiza que el hosting conserve el disco: verificá el montaje.
- Para mover imágenes ya existentes, respaldá la base y los archivos. Copiá el contenido de `frontend/imgs/productos/` a `STORAGE_DIR/productos/`, y el de `storage/reparaciones/` a `STORAGE_DIR/reparaciones/`, sin renombrar archivos. Verificá el acceso antes de quitar las copias anteriores. Incluí la base y el volumen en los respaldos.

## Órdenes canceladas

Cancelar una orden **no repone stock automáticamente**. Si los repuestos no se usaron y volvieron físicamente al depósito, abrí la orden cancelada y elegí **Devolver repuesto** para cada registro que vuelva completo. La devolución exige motivo y registra un movimiento de stock. No se permite agregar repuestos a una orden cancelada ni devolver un registro dos veces. No es un reembolso de dinero.

## Prueba de integración

En una **instancia local descartable**, prepará una base vacía `taller_roma`, propiedad de `taller_roma_app`. La prueba se conecta solo a `127.0.0.1`, aplica el esquema, usa datos ficticios y deja esos datos en la instancia; no la ejecutes sobre una base de trabajo. Pasá `ROMA_TEST_DB_PORT` y `ROMA_TEST_DB_PASSWORD` y corré `npm run test:integracion`. Cubre inicio en puerto alternativo, login, productos, órdenes, cancelación y devolución, y acceso a imágenes después de reiniciar.

Opcional: para probar el navegador, instalá Playwright localmente con `npm install --no-save --package-lock=false playwright`, prepará Chromium con `npx playwright install chromium` y agregá `ROMA_TEST_BROWSER=1` a la invocación. La prueba usa una ventana de celular y otra de PC, permite solo el origen local y no abre WhatsApp. Playwright no es una dependencia de producción.

Para verificar restauración, instalá `pg_dump` y `pg_restore` compatibles y agregá `ROMA_TEST_RESTORE_PORT` de **otra instancia PostgreSQL descartable**, local, con la misma contraseña del rol y una base vacía. Verifica registros y el contenido de fotos tras restaurar; no lo apuntes a una instalación de trabajo.

## Módulos internos disponibles en esta rama

- **Vehículos y maquinaria:** alta y edición del catálogo. El vínculo a un cliente sigue en Clientes y vehículos.
- **Presupuestos:** creación interna para un cliente activo, con varios repuestos y orden opcional del mismo cliente; revisión, respuesta registrada y estados. Publicar la respuesta la habilita en el portal del cliente, pero no envía mensajes ni reserva existencias.
- **Órdenes e inventario:** seguimiento de reparaciones, fotografías privadas, trazabilidad de ingresos, salidas, ajustes y devoluciones. Un ajuste absoluto se rechaza si cambió el stock desde que se abrió el formulario.
- **Cobros y pagos:** registro manual contra el saldo estimado de una orden lista o entregada, pagos parciales y anulación con motivo conservando el asiento. No procesa cobros, facturas fiscales ni reembolsos. Repetir un envío con el mismo identificador no duplica el registro.
- **Club Auxilio y suscripciones:** alta y edición de planes; activación y cancelación de períodos sin superposición por vehículo. Cada alta conserva el precio del plan al momento del registro. La vigencia se calcula por fecha de Argentina; no hay renovación automática.
- **Asistencia vial:** alta, técnico opcional, vínculo con la suscripción vigente y cambios de estado. Asignar o cambiar un técnico deja un aviso interno; no despacha proveedores.
- **Portal de clientes:** el taller vincula una cuenta a la ficha correcta en Configuración → Portal de clientes. El titular cambia su clave temporal, ve sus equipos y órdenes, envía información y solicita presupuestos de repuestos; solo ve respuestas y montos que el taller publica. No ve notas internas, fotos privadas, movimientos ni otras cuentas.
- **Contacto:** WhatsApp es un enlace opcional con el número configurado por el taller; nunca envía mensajes automáticamente.
- **Configuración y portal técnico:** el administrador da de alta y desactiva técnicos. El técnico inicia sesión para ver solo sus órdenes y asistencias, actualizar su avance y leer sus avisos.

### Actualizar una base existente

No reapliques el esquema sobre una base en uso. Respaldá la base y las imágenes y aplicá ambas migraciones en orden (`001_operaciones_taller.sql` y `002_portal_clientes.sql`). Para una base nueva, usá el esquema y el seed actuales. Los comandos y la lista de pruebas de entrega están en la [guía de despliegue](docs/DEPLOY.md).

En otra base descartable vacía, `npm run test:cuenta` usa las mismas variables, aplica las migraciones y prueba el correo y la recuperación con un SMTP local autenticado y TLS. Requiere OpenSSL para generar un certificado temporal de prueba. No usa un servicio externo ni envía correos reales a terceros.
