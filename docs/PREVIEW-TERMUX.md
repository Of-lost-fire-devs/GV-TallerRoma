# Probar el diseño de Taller Roma en Termux

Esta rama no está conectada a Render. En Android solo modifica la copia local de Taller Roma, no el sitio online.

1. Si el taller está corriendo en Termux, detenelo con Ctrl+C.
2. Guardá el actualizador **Actualizar-Taller-Roma-Cuenta.txt** en Descargas. Si nunca habilitaste esa carpeta,
   ejecutá una vez `termux-setup-storage` y aceptá el permiso.
3. Ejecutá `bash ~/storage/downloads/Actualizar-Taller-Roma-Cuenta.txt SHA_COMPLETO`, reemplazando
   `SHA_COMPLETO` por el commit de 40 caracteres entregado con la rama.
   El actualizador respalda PostgreSQL y los archivos locales antes de cambiar la app. No reemplaza tu base por una remota.
4. Cuando termine, ejecutá `bash ~/taller-roma.sh`. Desde Chrome abrí **http://127.0.0.1:3002/**
   para la portada o **http://127.0.0.1:3002/login** para entrar al panel. El mismo APK puede seguir abriendo directamente el login.
   No hay que reinstalar el APK. Dejá Termux corriendo mientras usás Chrome.
5. Para ver la portada con repuestos, entrá a **Productos → Configurar vidriera y carrusel** y destacá hasta ocho productos de prueba.
   El servidor prepara automáticamente la columna de visibilidad en la base local si todavía no existe.

En **Club Auxilio** creá un plan con precio y elegí **Mostrar en el inicio**. Con tres planes publicados, la portada muestra dos arriba y uno ancho abajo en PC. Desde **Suscripciones** activá la ficha y registrá la mensualidad solo después de cobrarla. El alta no suma a la caja. Si se cumplen los siete días de gracia sin cobrar, la cobertura se suspende incluso en la instalación local, sin depender de un proceso programado.

Para volver al código anterior, repetí los pasos 1, 3 y 4 con el commit de la versión anterior.
Eso cambia el código, no restaura una copia antigua de los datos.
