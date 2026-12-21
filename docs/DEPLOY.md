# Entrega y despliegue de Taller Roma

## Elegir dónde vive la base

| Instalación | Taller durante un corte de Internet | Clientes fuera del taller |
| --- | --- | --- |
| Node y PostgreSQL instalados en el taller (recomendado para trabajar sin Internet) | Sí, en el equipo anfitrión y en la red local operativa. | Sí, solo mientras el taller tenga Internet y el ingreso HTTPS esté accesible. |
| Node y PostgreSQL en un hosting | No. | Sí, mientras el hosting esté operativo y el cliente tenga conexión. |

Usá **una base y un almacenamiento**. El modo local no copia ni sincroniza datos entre dos instalaciones: el panel y el portal consultan la misma base. No hay cola de escrituras sin servidor ni caché de clientes en el navegador. Si deja de funcionar el servidor, PostgreSQL o el router local, recuperá ese servicio primero. Para una instalación comercial con operación local conviene un equipo siempre encendido, UPS y una copia protegida fuera del equipo.

## 1. Instalar y preparar la base

- Instalá Node.js 24 y PostgreSQL (probado con 17). En un directorio de la rama de entrega ejecutá `npm ci --omit=dev`. No hace falta un build separado.
- Para una base nueva, como administrador de PostgreSQL:

  ```sql
  CREATE ROLE taller_roma_app LOGIN;
  \password taller_roma_app
  CREATE DATABASE taller_roma OWNER taller_roma_app;
  ```

  `\password` es un comando de `psql` y solicita la clave sin escribirla en SQL ni dejarla en el historial. Ajustá el puerto si corresponde.

  ```sh
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/schema.sql
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/seed.sql
  ```

- Si la base ya existe, **no corras `schema.sql`** y hacé el respaldo del punto 4. Tanto en una instalación nueva como en una actualización, aplicá las migraciones **en orden**:

  ```sh
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/migrations/001_operaciones_taller.sql
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/migrations/002_portal_clientes.sql
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/migrations/003_cobros_y_ventas.sql
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/migrations/004_panel_y_retiros.sql
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/migrations/005_presupuestos_vistos.sql
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/migrations/006_anular_gastos.sql
  psql -X -h 127.0.0.1 -U taller_roma_app -d taller_roma -v ON_ERROR_STOP=1 -f database/migrations/007_cuenta_recuperacion.sql
  ```

- Copiá `.env.example` a `.env` con permisos privados. Completá DB y una clave de sesión larga, aleatoria y exclusiva de esta instalación. No uses datos de prueba. Si hay PostgreSQL administrado, configurá TLS y la CA indicada por el proveedor, sin desactivar la validación. La base debe conservar el nombre y el rol anteriores.
- Por única vez, con la configuración ya preparada, ejecutá `node backend/scripts/crear-admin.js` como usuario del servicio. No compartas esa cuenta con clientes.
- `WHATSAPP_NUMBER` es el número **confirmado por el taller**, en formato internacional, solo dígitos (sin `+`, espacios ni guiones). Vacío: no se presenta un enlace. Probar que abre el contacto correcto sin enviar un mensaje. El enlace es optativo; no envía nada por sí solo y no funciona sin Internet.

## 2. Levantarlo y elegir cómo se accede

### Equipo del taller (Linux)

1. Mantené PostgreSQL escuchando solo en loopback, sin publicar el puerto 5432. Reservá una IP para el anfitrión en el router y resolvé el nombre local por DNS del taller, no por un DNS externo. No abras Node ni PostgreSQL al exterior.
2. Para el ejemplo de [servicio systemd](deploy/taller-roma.service), prepará el usuario de sistema `tallerroma`, clon en `/opt/taller-roma`, Node 24 accesible en `/usr/bin/node` y `.env` legible solo por el servicio. Si tu ruta o servicio PostgreSQL difieren, adaptá el archivo. Usá `HOST=127.0.0.1`, `PORT=3002`, `STORAGE_DIR=/var/lib/taller-roma`, `TRUST_PROXY=loopback` y `NODE_ENV=production`. `StateDirectory` prepara el directorio de datos al instalar el servicio. Instalá la unidad en `/etc/systemd/system/taller-roma.service`, luego ejecutá `sudo systemctl daemon-reload` y `sudo systemctl enable --now taller-roma`. Mirá fallos con `sudo journalctl -u taller-roma -n 50`.
3. Poné un proxy HTTPS local delante. El [ejemplo de Caddy](deploy/Caddyfile.example) usa un nombre local; el DNS de la red tiene que resolverlo aun sin Internet. Si usás una CA interna, instalá su certificado **raíz público** como confiable en cada equipo autorizado; nunca distribuyas la clave privada. No desactives la validación de certificados. Usá el enlace HTTPS local para operar, incluso cuando Internet anda.
4. Para clientes remotos, usá un dominio HTTPS propio o un ingreso configurado para reenviar **solo** el portal y sus recursos. El bloque opcional del ejemplo separa el dominio de clientes del local. Comprobá que /admin y /tecnico den 404 desde afuera; mantené los respaldos y el volumen fuera de cualquier ruta pública. Si el ISP no admite conexiones entrantes, necesitás un ingreso compatible con tu red. No publiques los puertos de Node o PostgreSQL para resolverlo.

### Hosting

Configurá inicio `npm start`, puerto del proveedor, `HOST=0.0.0.0` si su plataforma lo requiere, HTTPS y `NODE_ENV=production`. Usá `TRUST_PROXY` solo para la IP o red real de un proxy que sobrescribe las cabeceras reenviadas y bloquea el acceso directo. Asegurá las credenciales, TLS de PostgreSQL cuando aplique y un volumen persistente en la ruta absoluta `STORAGE_DIR`. No hay operación local durante un corte con esta opción.

## 3. Prueba de entrega con datos ficticios

1. Entrá como administrador; creá dos clientes y dos máquinas distintas. Vinculá un usuario a cada cliente. Desde dos sesiones separadas, verificá que cada cliente vea solo su máquina, sus órdenes y sus presupuestos; el portal no debe abrir el panel admin ni fotos privadas por URL.
2. Desde un celular pedí un presupuesto para la máquina. Desde el taller abrilo, revisá cantidades y precios, registrá una respuesta y comprobá en la cuenta correcta qué quedó visible. Repetí en PC. Un presupuesto no cobra, no reserva stock y no dispara un WhatsApp.
3. Creá una orden, asigná un técnico, probá el avance con ese usuario y revisá el cambio en el portal. Probá también un ajuste de stock, una orden cancelada con devolución física, el registro manual de un cobro y una asistencia.
4. Probá desde el equipo del taller con la **salida a Internet del router desconectada**, sin apagar Wi-Fi/LAN ni servidor. Volvé a abrir la URL local, iniciá sesión y guardá una operación reversible sobre datos ficticios. Volvé a abrirla para comprobar que se guardó. Al reconectar Internet, confirmá que el portal remoto ve lo que corresponde sin importar archivos ni esperar una sincronización.
5. Reiniciá el proceso y verificá que una foto del taller siga disponible solo como admin. Probá desde fuera de la red el inicio de sesión HTTPS y que tus puertos privados no aparezcan publicados.

`GET /prueba-servidor` devuelve 200 si PostgreSQL responde o 503 si no está disponible. No sustituye la prueba de una orden real.

## 4. Respaldo y restauración

En una ventana de mantenimiento **detené la app** para que no cambien filas ni imágenes mientras se copian. PostgreSQL debe quedar encendido. Entrá con un usuario que pueda leer el volumen y guardá las copias con permisos privados; ajustá las rutas y opciones de conexión.

```sh
umask 077
dir="$(mktemp -d /ruta/privada/roma-XXXXXX)"
pg_dump -h 127.0.0.1 -U taller_roma_app -d taller_roma -Fc -f "$dir/taller_roma.dump"
tar -C /var/lib/taller-roma -czf "$dir/imagenes.tar.gz" productos reparaciones
```

Revisá ambos estados de salida antes de dar la copia por buena, volvé a iniciar el servicio y guardá una copia cifrada fuera del anfitrión. Resguardá los secretos de configuración por separado. Usá las herramientas cliente de la misma versión mayor de PostgreSQL que el servidor o una compatible.

Antes de la entrega, en **otro servidor descartable** con una base `taller_roma` vacía, rol `taller_roma_app` y un volumen limpio, restaurá la base, extraé la copia de imágenes y verificá login, orden y foto. No ejecutes esto contra la base que está en uso ni desempaquetes archivos de origen desconocido:

```sh
pg_restore -h 127.0.0.1 -U taller_roma_app -d taller_roma --no-owner --no-privileges --exit-on-error /ruta/privada/copia/taller_roma.dump
tar -xzf /ruta/privada/copia/imagenes.tar.gz -C /ruta/del/volumen-de-prueba
```

Para una recuperación real, usá el mismo procedimiento en una instalación vacía, con versión de app compatible con la copia. Si rotás el secreto de sesión, todos deberán volver a iniciar sesión.


## Demo Android existente

Solo para la demo reparada que usa PostgreSQL nativo de Termux. No es una instalación de producción. Cerrá el servidor con Ctrl+C, guardá `actualizar-termux.sh` en Descargas y ejecutá `bash ~/storage/downloads/actualizar-termux.sh SHA_COMPLETO` (usá la revisión publicada que se te indicó). El actualizador usa Internet, guarda un respaldo local de la base y los archivos, aplica solo migraciones y deja la versión anterior en el contenedor. Después iniciá con `bash ~/taller-roma.sh`. El APK no se reinstala. No borres los respaldos ni reinstales Termux para actualizar.

## Correo de cuenta y recuperación

1. Aplicá `007_cuenta_recuperacion.sql` si actualizás una base existente. Para una instalación nueva, seguí el mismo flujo de esquema y migraciones.
2. Configurá las variables `ROMA_SMTP_*` de `.env.example` y reiniciá. Usá un remitente autorizado por el proveedor y credenciales de servicio; no las subas a Git. Se admite SMTP con TLS directo (465) o STARTTLS obligatorio (por ejemplo, 587). La entrega depende de la conexión a Internet y del proveedor. No se usa el buzón personal de un administrador.
3. Cada usuario entra a **Mi cuenta**, ingresa su contraseña actual y confirma por código el correo existente o uno nuevo. Los correos de cuentas anteriores no se consideran verificados automáticamente; si alguien perdió la clave antes de confirmar el correo, usá el procedimiento administrativo de restablecimiento.
4. Probá desde un navegador privado **¿Olvidaste tu contraseña?** con esa cuenta después de verificar el correo. Introducí el código de seis dígitos en la misma sesión que lo solicitó. Vence en diez minutos, admite cinco intentos y no se reutiliza. Si se solicita otro código después del intervalo de un minuto, solo sirve el más reciente.
5. Probá con un buzón controlado antes de habilitarlo a clientes: confirmá recepción real, cambio de contraseña, rechazo de la anterior y cierre de otras sesiones. La aplicación no registra los códigos ni las contraseñas.

La operación local y el cambio de contraseña con la contraseña actual no necesitan SMTP. Si SMTP no está configurado, **Mi cuenta** permite guardar un correo nuevo con la contraseña actual: queda sin verificar y puede usarse para iniciar sesión, pero no para recuperar la contraseña hasta confirmarlo. La demo de Termux deja el envío deshabilitado hasta configurar un remitente válido.

En la demo Android reparada, si también querés probar entrega de correos, las variables `ROMA_SMTP_*` van en el `.env` privado del proyecto dentro del contenedor Debian, en `/home/romalocal/taller-roma/.env`. No uses el `demo.env` que genera el lanzador, porque se vuelve a escribir en cada arranque. El actualizador conserva el `.env` del proyecto.

### Registro de clientes desde el portal

**Crear cuenta de cliente** abre `/registro` y registra una solicitud, sin acceso automático al historial. El administrador revisa las solicitudes en **Configuración → Portal de clientes**. Debe confirmar con el titular el usuario exacto por un canal que ya conozca el taller, no asumir identidad por el correo indicado en el formulario. Puede elegir una ficha activa sin cuenta o crear una nueva sin historial. Después de aprobar, el cliente vuelve al login y entra con la contraseña que eligió. Las cuentas administrativas y técnicas siguen siendo de alta interna.

Este alta y la aprobación no envían correo y funcionan también por la red local. Para recuperación de contraseña sigue siendo necesario configurar SMTP y verificar la dirección desde **Mi cuenta**.

### Portada y catálogo público (rama de prueba)

La portada abre en `/`; `/login` y las rutas de administración, técnicos y clientes conservan su acceso habitual.
`/catalogo`, `/servicios`, `/contacto` y `/presupuesto` son públicos. Sin introducir una variable adicional, la portada funciona y
ningún producto se publica por defecto. Entrá como administrador a **Productos → Configurar vidriera y carrusel**.
Buscá el repuesto, elegí **Solo inventario**, **Mostrar en catálogo** o **Mostrar en catálogo y carrusel**, y guardá.
La portada refleja los cambios sin tocar Render ni redesplegar. El carrusel admite hasta ocho productos destacados.
Antes de publicar un producto, revisá la descripción y la foto. La variable anterior del prototipo
`ROMA_PUBLIC_PRODUCT_CODES` ya no se usa: volvé a elegir desde el panel si la habías configurado.
No se publica ni el precio ni la cantidad en stock ni se añaden pagos en línea.
Si desactivás un producto, vuelve a Solo inventario. Reactivarlo no lo publica de nuevo automáticamente.

`WHATSAPP_NUMBER` es opcional y solo debe contener el número de atención verificado, en formato internacional
sin espacios ni signo `+`. Si no se configura, la página ofrece el portal, sin mostrar un enlace de WhatsApp vacío.
Para solicitar presupuesto, el cliente puede revisar una selección de hasta 10 repuestos, iniciar sesión y
confirmarla en el formulario habitual;
las cuentas nuevas siguen requiriendo aprobación. No se envía nada hasta que la persona confirma el formulario.

Al arrancar el servidor aplica la migración 008 automáticamente si falta; no hace falta correr SQL manualmente.
El usuario de PostgreSQL debe ser dueño de la tabla de productos. No hay dependencias nuevas.
Para probar en Render sin afectar tu demo,
usá un servicio aparte vinculado a la rama de prueba y una base descartable. El sistema de archivos del plan Free
no conserva imágenes subidas cuando reinicia; los productos sin una foto disponible muestran el marcador del taller.

### Alta directa con correo
Configurá `ROMA_CORREO_FROM` con un remitente autorizado y `RESEND_API_KEY`
como secreto de Render, o usá el SMTP existente si tu alojamiento lo permite.
Cuando el envío esté probado, configurá `ROMA_REGISTRO_AUTOMATICO=true` y desplegá.
El arranque aplica 009 si está activa esta opción y 007 ya está instalada.
Las altas nuevas verificadas crean una ficha propia; no toman fichas ya registradas.
Sin la opción configurada, se mantiene el flujo anterior para no cortar el acceso.
