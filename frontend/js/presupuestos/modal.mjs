import { $, API, escapar, numeroSolicitud, claseEstado, nombreEstado,
    texto, mensaje, formatearFecha, renderizarColeccion, precioValido, precioCentavos, formatearCentavos,
    unidadesSolicitadas, revisionCompleta, cantidadMaxima, stockModificado, resumenConfirmado } from './comun.mjs';
import { consultar } from './api.mjs';
import { mostrarDisponibilidad, crearProductoDetalle, renderizarProductosDetalle, renderizarHistorial } from './detalle.mjs';

export function modalPresupuesto({ cargarPresupuestos }) {
    const modal = $('presupuestoModal');
    const esAdmin = API.startsWith('/admin/');
    let consultaDetalle = 0, detalleActual = null;
    let modo = 'detalle', guardando = false, nuevoEstado = null, borradorRespuesta = null;

    const transiciones = {
        pendiente: ['cancelado'],
        en_revision: ['cancelado'],
        respondido: ['listo', 'cancelado'],
        listo: ['finalizado', 'cancelado'],
        finalizado: [],
        cancelado: []
    };

    const accionesEstado = {
        listo: {
            boton: 'marcarListo',
            titulo: 'Marcar como listo',
            descripcion: 'Confirmá que los productos están preparados para su retiro o envío.',
            aviso: 'Esta operación no reserva ni descuenta existencias ni envía mensajes al cliente.',
            clase: 'presupuesto-btn-listo',
            exito: 'Presupuesto marcado como listo correctamente.'
        },
        finalizado: {
            boton: 'finalizarPresupuesto',
            titulo: 'Finalizar presupuesto',
            descripcion: 'Confirmá que la gestión del presupuesto ha concluido.',
            aviso: 'El presupuesto quedará cerrado definitivamente. Esta operación no registra una venta ni descuenta existencias.',
            clase: 'presupuesto-btn-finalizar',
            exito: 'Presupuesto finalizado correctamente.'
        },
        cancelado: {
            boton: 'cancelarPresupuesto',
            titulo: 'Cancelar presupuesto',
            descripcion: 'Confirmá que deseás cancelar esta solicitud.',
            aviso: 'La cancelación es definitiva. Se conservarán los productos, la respuesta registrada y el historial.',
            clase: 'presupuesto-btn-peligro',
            exito: 'Presupuesto cancelado correctamente.'
        }
    };

    // PERMISOS Y MODOS DEL MODAL

    function puedeRevisar() {
        return Boolean(detalleActual?.productos.length &&
            ['pendiente', 'en_revision'].includes(detalleActual.presupuesto.estado_codigo));
    }

    function puedeResponder() {
        return Boolean(detalleActual &&
            ['pendiente','en_revision'].includes(detalleActual.presupuesto.estado_codigo) &&
            !detalleActual.respuesta);
    }

    function puedeAceptar() {
        return Boolean(detalleActual?.productos.length &&
            detalleActual.presupuesto.estado_codigo === 'en_revision' &&
            detalleActual.productos.every(revisionCompleta) &&
            detalleActual.productos.some(p => Number(p.cantidad_confirmada) > 0) &&
            !stockModificado(detalleActual.productos));
    }

    function puedeCambiarEstado(destino) {
        const actual = detalleActual?.presupuesto.estado_codigo;
        return esAdmin && Boolean(transiciones[actual]?.includes(destino)) &&
            !(destino === 'listo' && detalleActual?.respuesta?.decision === 'rechazado');
    }

    function actualizarAcciones() {
        const consultando = modo === 'detalle';

        const grupos = {
            revision: ['revisionContenido', 'cancelarRevision', 'guardarRevision'],
            respuesta: ['respuestaContenido', 'cancelarRespuesta', 'guardarRespuesta'],
            estado: ['estadoContenido', 'cancelarEstado', 'guardarEstado']
        };

        Object.entries(grupos).forEach(([grupo, ids]) => {
            ids.forEach(id => { $(id).hidden = modo !== grupo; });
        });

        $('finalizarDetalle').hidden = !consultando;
        $('revisarPresupuesto').hidden = !consultando || !puedeRevisar();
        $('responderPresupuesto').hidden = !consultando || !puedeResponder();

        $('revisarPresupuesto').disabled = guardando || !puedeRevisar();
        $('responderPresupuesto').disabled = guardando || !puedeResponder();
        $('respuestaRevisar').hidden = modo !== 'respuesta' || !puedeRevisar();
        $('respuestaRevisar').disabled = guardando;

        Object.entries(accionesEstado).forEach(([destino, accion]) => {
            const permitido = puedeCambiarEstado(destino);

            $(accion.boton).hidden = !consultando || !permitido;
            $(accion.boton).disabled = guardando || !permitido;
        });

        [
            'finalizarDetalle', 'cerrarPresupuesto',
            'cancelarRevision', 'cancelarRespuesta', 'cancelarEstado'
        ].forEach(id => { $(id).disabled = guardando; });
    }

    function cambiarModo(nuevoModo = 'detalle') {
        modo = nuevoModo;

        if (modo !== 'revision') {
            $('revisionProductos').replaceChildren();
            mensaje('revisionMensaje');
        }

        if (modo !== 'respuesta') {
            $('respuestaProductos').replaceChildren();
            $('respuestaForm').reset();
            mensaje('respuestaMensaje');
            actualizarContador();
        }

        if (modo !== 'estado') {
            nuevoEstado = null;
            $('estadoForm').reset();
            mensaje('estadoMensaje');
            texto('estadoDisponibilidad', '');
            $('guardarEstado').disabled = true;
        }

        actualizarAcciones();

        if (detalleActual) {
            const titulos = {
                detalle: 'Solicitud',
                revision: 'Revisar solicitud',
                respuesta: 'Responder solicitud',
                estado: 'Gestionar solicitud'
            };

            texto('detalleTitulo',
                `${titulos[modo]} ${numeroSolicitud(detalleActual.presupuesto.id)}`);
        }
    }

    function bloquearGuardado(bloqueado) {
        guardando = bloqueado;

        $('revisionForm').querySelectorAll('input,[data-paso]')
            .forEach(input => { input.disabled = bloqueado; });

        $('respuestaTexto').disabled = bloqueado;
        $('respuestaPublicar').disabled = bloqueado;
        $('respuestaDecision').disabled = bloqueado;

        ['guardarRevision', 'guardarRespuesta', 'guardarEstado']
            .forEach(id => { $(id).disabled = bloqueado; });

        texto('guardarRevision', bloqueado && modo === 'revision'
            ? 'Guardando...' : 'Guardar revisión');

        texto('guardarRespuesta', bloqueado && modo === 'respuesta'
            ? 'Registrando...' : 'Registrar respuesta');

        texto('guardarEstado', bloqueado && modo === 'estado'
            ? 'Actualizando...' : accionesEstado[nuevoEstado]?.titulo || 'Confirmar estado');

        actualizarAcciones();

        if (!bloqueado) {
            if (modo === 'revision') actualizarTotalesRevision();
            if (modo === 'respuesta') actualizarContador();
            if (modo === 'estado') validarCambioEstado();
        }
    }

    // REVISIÓN ADMINISTRATIVA

    function crearProductoRevision(p) {
        const tarjeta = crearProductoDetalle(p);
        const maximo = cantidadMaxima(p);
        const cantidad = Math.min(Number(p.cantidad_confirmada ?? maximo), maximo);
        const precio = Number(p.precio_confirmado ?? p.precio_actual).toFixed(2);

        tarjeta.dataset.productoId = p.producto_id;

        tarjeta.insertAdjacentHTML('beforeend', `
            <div class="presupuesto-revision-campos">
                <div class="presupuesto-cantidad-control">
                    <label for="revisionCantidad-${Number(p.producto_id)}">Cantidad confirmada</label>
                    <div class="presupuesto-cantidad-pasos">
                        <button type="button" class="presupuesto-btn" data-paso="-1" aria-label="Quitar una unidad">−</button>
                        <input id="revisionCantidad-${Number(p.producto_id)}" type="number" inputmode="numeric"
                            class="revision-cantidad" min="0" max="${maximo}" step="1" value="${cantidad}" required>
                        <button type="button" class="presupuesto-btn" data-paso="1" aria-label="Sumar una unidad">+</button>
                    </div>
                    <small>Máximo para este pedido: ${maximo}</small>
                </div>
                <label>
                    Precio unitario confirmado ($)
                    <input type="number" class="revision-precio"
                        min="0" max="9999999999.99" step="0.01"
                        value="${precio}" required>
                </label>
                <div class="presupuesto-revision-subtotal">
                    <span>Subtotal confirmado</span>
                    <strong class="revision-subtotal">$0,00</strong>
                </div>
            </div>`);

        return tarjeta;
    }

    const tarjetasRevision = () =>
        [...$('revisionProductos').querySelectorAll('[data-producto-id]')];

    function actualizarTotalesRevision() {
        if (!detalleActual || modo !== 'revision') return false;

        const tarjetas = tarjetasRevision();
        let unidades = 0, total = 0n, valido = tarjetas.length > 0;

        tarjetas.forEach(tarjeta => {
            const cantidad = tarjeta.querySelector('.revision-cantidad');
            const precio = tarjeta.querySelector('.revision-precio');
            const subtotal = tarjeta.querySelector('.revision-subtotal');
            const actual = Number(cantidad.value);
            tarjeta.querySelector('[data-paso="-1"]').disabled = guardando || actual <= 0;
            tarjeta.querySelector('[data-paso="1"]').disabled = guardando || actual >= Number(cantidad.max);

            if (!cantidad.checkValidity() || !precio.checkValidity() ||
                !Number.isInteger(Number(cantidad.value)) || !precioValido(precio.value)) {
                valido = false;
                subtotal.textContent = '—';
                return;
            }

            const cantidadProducto = Number(cantidad.value);
            const centavos = BigInt(cantidadProducto) * precioCentavos(precio.value);

            unidades += cantidadProducto;
            total += centavos;
            subtotal.textContent = formatearCentavos(centavos);
        });

        texto('revisionCantidad', valido ? unidades : '—');
        texto('revisionTotal', valido ? formatearCentavos(total) : '—');

        mostrarDisponibilidad('revisionDisponibilidad', unidades,
            unidadesSolicitadas(detalleActual.productos), valido);

        $('guardarRevision').disabled = !valido || guardando;
        return valido;
    }

    function iniciarRevision() {
        if (!puedeRevisar() || guardando || !['detalle','respuesta'].includes(modo)) return;

        if (modo === 'respuesta') borradorRespuesta = {
            mensaje: $('respuestaTexto').value,
            publicar: $('respuestaPublicar').checked,
            decision: $('respuestaDecision').value
        };
        cambiarModo('revision');
        renderizarColeccion('revisionProductos', detalleActual.productos, crearProductoRevision);
        actualizarTotalesRevision();

        $('revisionContenido').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function obtenerDatosRevision() {
        return tarjetasRevision().map(tarjeta => ({
            producto_id: Number(tarjeta.dataset.productoId),
            cantidad_confirmada: Number(tarjeta.querySelector('.revision-cantidad').value),
            precio_confirmado: tarjeta.querySelector('.revision-precio').value
        }));
    }

    async function guardarRevision(evento) {
        evento.preventDefault();

        if (guardando || modo !== 'revision' ||
            !puedeRevisar() || !actualizarTotalesRevision()) return;

        await guardarOperacion(
            'revision', 'PATCH',
            { productos: obtenerDatosRevision() },
            'Revisión guardada correctamente.'
        );
    }

    // RESPUESTA ADMINISTRATIVA

    function actualizarContador() {
        const valor = $('respuestaTexto').value;
        const longitud = valor.length;

        texto('respuestaContador', `${longitud} / 2000 caracteres`);
        $('respuestaContador').classList.toggle('limite', longitud >= 2000);

        $('guardarRespuesta').disabled =
            guardando || modo !== 'respuesta' ||
            !valor.trim() || longitud > 2000 || !puedeResponder() ||
            ($('respuestaDecision').value === 'aceptado' && !puedeAceptar());
    }

    function actualizarDecision() {
        const acepta = $('respuestaDecision').value === 'aceptado';
        $('respuestaImportes').hidden = !acepta;
        mensaje('respuestaMensaje', acepta && !puedeAceptar()
            ? 'Para aceptar, confirmá primero las cantidades y precios disponibles.' : '', acepta && !puedeAceptar());
        actualizarContador();
    }

    function actualizarCanal() {
        texto('respuestaCanal', $('respuestaPublicar').checked ? 'Portal del cliente' : 'Registro interno');
    }

    function renderizarRespuestaRegistrada(respuesta, presupuesto) {
        $('respuestaRegistrada').hidden = !respuesta;
        const formulario = $('respuestaPublicarForm');
        formulario.reset();
        const id = Number(presupuesto?.id);
        const puedePublicar = esAdmin && respuesta && !respuesta.visible_cliente && presupuesto?.cliente_id &&
            ['respondido', 'listo', 'finalizado'].includes(presupuesto.estado_codigo) &&
            Number.isSafeInteger(id) && id > 0;
        formulario.hidden = !puedePublicar;
        if (puedePublicar) formulario.action = `/admin/portal-clientes/presupuestos/${id}/publicar`;
        else formulario.removeAttribute('action');

        texto('respuestaVisibilidad', respuesta?.visible_cliente ? 'Visible en el portal' : 'Registro interno');
        texto('respuestaResponsable', respuesta?.responsable || 'No informado');
        texto('respuestaFecha', respuesta ? formatearFecha(respuesta.creado_en) : '');
        texto('respuestaMensajeRegistrado', respuesta?.mensaje || '');
    }

    function iniciarRespuesta() {
        if (!puedeResponder() || guardando || modo !== 'detalle') return;

        const { presupuesto: p, productos } = detalleActual;
        const registrado = p.tipo_cliente === 'registrado';

        cambiarModo('respuesta');
        $('respuestaForm').reset();
        $('respuestaDecision').value = borradorRespuesta?.decision ?? (puedeAceptar() ? 'aceptado' : 'rechazado');
        $('respuestaTexto').value = borradorRespuesta?.mensaje ?? '';
        $('respuestaPublicar').checked = borradorRespuesta?.publicar ?? false;
        borradorRespuesta = null;

        texto('respuestaDestinatario',
            registrado ? p.usuario || p.cliente : p.cliente || 'No informado');

        $('respuestaPublicacion').hidden = !p.cliente_id;
        actualizarCanal();

        renderizarColeccion('respuestaProductos', productos, crearProductoDetalle);

        const { unidades, total } = resumenConfirmado(productos);

        texto('respuestaCantidad', unidades);
        texto('respuestaTotal', formatearCentavos(total));

        mostrarDisponibilidad('respuestaDisponibilidad',
            unidades, unidadesSolicitadas(productos));

        actualizarDecision();

        $('respuestaContenido').scrollIntoView({ behavior: 'smooth', block: 'start' });
        $('respuestaTexto').focus({ preventScroll: true });
    }

    async function guardarRespuesta(evento) {
        evento.preventDefault();

        if (guardando || modo !== 'respuesta' || !puedeResponder()) return;

        const contenido = $('respuestaTexto').value.trim();

        if (!contenido || contenido.length > 2000) {
            mensaje('respuestaMensaje',
                'Ingresá un mensaje válido de hasta 2000 caracteres.', true);
            return;
        }

        const decision = $('respuestaDecision').value;
        if (decision === 'aceptado' && !puedeAceptar()) return;

        const publicar = Boolean(detalleActual.presupuesto.cliente_id && $('respuestaPublicar').checked);
        const alcance = publicar ? 'El cliente podrá verla en su portal.' : 'La respuesta quedará como registro interno.';
        if (!window.confirm(`¿Registrar la respuesta? No podrá volver a editarse desde la revisión. ${alcance}`)) return;

        await guardarOperacion(
            'respuesta', 'POST',
            { mensaje: contenido, publicar_cliente: publicar, decision },
            'Respuesta registrada correctamente.'
        );
    }

    // GESTIÓN DE ESTADOS ADMINISTRATIVOS

    function validarCambioEstado() {
        const valido = modo === 'estado' &&
            puedeCambiarEstado(nuevoEstado);

        let problema = '';

        if (valido && nuevoEstado === 'listo') {
            const { productos, respuesta } = detalleActual;

            if (!respuesta) {
                problema = 'El presupuesto no tiene una respuesta registrada.';
            } else if (!productos.length || !productos.every(revisionCompleta)) {
                problema = 'El presupuesto no tiene una revisión completa.';
            } else if (!productos.some(p => Number(p.cantidad_confirmada) > 0)) {
                problema = 'No hay unidades confirmadas para preparar el pedido.';
            } else if (stockModificado(productos)) {
                problema = 'Las existencias actuales no permiten preparar las cantidades confirmadas.';
            }
        }

        if (problema) {
            mensaje('estadoMensaje', problema, true);
        }

        $('guardarEstado').disabled = guardando || !valido || Boolean(problema);

        return valido && !problema;
    }

    function iniciarCambioEstado(destino) {
        if (guardando || modo !== 'detalle' || !puedeCambiarEstado(destino)) return;

        const accion = accionesEstado[destino];
        const { presupuesto, productos } = detalleActual;

        nuevoEstado = destino;
        cambiarModo('estado');

        texto('estadoTitulo', accion.titulo);
        texto('estadoDescripcion', accion.descripcion);
        texto('estadoAviso', accion.aviso);

        texto('estadoActual', presupuesto.estado || nombreEstado(presupuesto.estado_codigo));
        texto('estadoNuevo', nombreEstado(destino));

        $('estadoActual').className =
            `presupuesto-estado ${claseEstado(presupuesto.estado_codigo)}`;

        $('estadoNuevo').className =
            `presupuesto-estado ${claseEstado(destino)}`;

        $('guardarEstado').className =
            `presupuesto-btn presupuesto-btn-estado ${accion.clase}`;

        texto('guardarEstado', accion.titulo);
        mensaje('estadoMensaje');

        $('estadoDisponibilidad').className = '';
        texto('estadoDisponibilidad', '');

        if (destino === 'listo' && productos.length &&
            productos.every(revisionCompleta)) {

            const { unidades } = resumenConfirmado(productos);

            mostrarDisponibilidad('estadoDisponibilidad',
                unidades, unidadesSolicitadas(productos));

            if (stockModificado(productos)) {
                $('estadoDisponibilidad').className = 'presupuesto-disponibilidad agotado';
                texto('estadoDisponibilidad', 'Existencias insuficientes actualmente.');
            }
        }

        validarCambioEstado();

        $('estadoContenido').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    async function guardarEstado(evento) {
        evento.preventDefault();

        if (guardando || !validarCambioEstado()) return;

        const destino = nuevoEstado;
        const accion = accionesEstado[destino];

        if (!window.confirm(
            `¿Confirmar el cambio a ${nombreEstado(destino)}?\n\n${accion.aviso}`
        )) return;

        await guardarOperacion(
            'estado', 'PATCH',
            { estado: destino },
            accion.exito
        );
    }

    // GUARDADO Y ACTUALIZACIÓN DEL PANEL

    async function guardarOperacion(operacion, metodo, datos, exito) {
        const id = detalleActual.presupuesto.id;
        const campoMensaje = `${operacion}Mensaje`;

        const mensajes = {
            revision: 'Guardando revisión...',
            respuesta: 'Registrando respuesta...',
            estado: 'Actualizando estado...'
        };

        bloquearGuardado(true);
        mensaje(campoMensaje, mensajes[operacion]);

        try {
            await consultar(`${API}/${id}/${operacion}`, metodo, datos);

        } catch (error) {
            console.error(`Error al guardar ${operacion}:`, error);
            mensaje(campoMensaje, error.message, true);
            bloquearGuardado(false);
            return;
        }

        // El servidor confirmó la operación.
        // Un fallo de recarga no debe provocar otro envío.

        let volverAlBorrador = false;
        try {
            cambiarModo('detalle');

            const actualizado = await abrirDetalle(id);
            volverAlBorrador = actualizado && operacion === 'revision' && Boolean(borradorRespuesta);
            const listadoActualizado = await cargarPresupuestos();

            if (modal.open) {
                mensaje('detalleMensaje', actualizado && listadoActualizado
                    ? exito
                    : `${exito} Actualizá la página para consultar todos los cambios.`);
            }

        } catch (error) {
            console.error('Error al actualizar el panel:', error);

            mensaje('detalleMensaje',
                `${exito} Actualizá la página para consultar los cambios.`);

        } finally {
            bloquearGuardado(false);
            if (volverAlBorrador) iniciarRespuesta();
        }
    }

    // DETALLE DEL PRESUPUESTO

    async function abrirDetalle(id, responderDirectamente = false) {
        const consultaActual = ++consultaDetalle;
        detalleActual = null;

        cambiarModo('detalle');
        renderizarRespuestaRegistrada(null);

        texto('detalleTitulo', `Solicitud ${numeroSolicitud(id)}`);
        $('detalleContenido').hidden = true;

        mensaje('detalleMensaje', 'Cargando información del presupuesto...');

        if (!modal.open) modal.showModal();

        try {
            const marcado = await consultar(`${API}/${id}/visto`, 'PATCH', {});
            const datos = await consultar(`${API}/${id}`);
            if (marcado) void cargarPresupuestos();

            if (!modal.open || consultaActual !== consultaDetalle) return false;

            if (!datos?.presupuesto || !Array.isArray(datos.productos) ||
                !Array.isArray(datos.historial)) {
                throw new Error('El detalle recibido no es válido.');
            }

            const p = datos.presupuesto;

            const campos = {
                detalleCliente: p.cliente || 'No informado',
                detalleTipo: p.tipo_cliente === 'registrado' ? 'Registrado' : p.tipo_cliente === 'taller' ? 'Cliente del taller' : 'Invitado',
                detalleUsuario: p.usuario || 'No registrado',
                detalleEmail: p.email || 'No informado',
                detalleTelefono: p.telefono || 'No informado',
                detalleFecha: formatearFecha(p.creado_en),
                detalleEstado: p.estado_codigo === 'pendiente' ? (p.visto_en ? 'Revisado' : 'Sin revisión')
                    : p.estado_codigo === 'en_revision' ? 'Revisado'
                    : p.estado_codigo === 'respondido' && p.decision ? (p.decision === 'aceptado' ? 'Aceptado' : 'Rechazado')
                    : p.estado,
                detalleObservaciones: p.observaciones || 'Sin observaciones.'
            };

            Object.entries(campos).forEach(([id, valor]) => texto(id, valor));

            $('detalleEstado').className =
                `presupuesto-estado ${claseEstado(p.estado_codigo)}`;

            renderizarProductosDetalle(datos.productos);
            renderizarHistorial(datos.historial);
            renderizarRespuestaRegistrada(datos.respuesta, p);

            detalleActual = datos;

            texto('revisarPresupuesto', p.estado_codigo === 'en_revision'
                ? 'Editar cantidades y precios' : 'Confirmar cantidades y precios');

            actualizarAcciones();
            mensaje('detalleMensaje');

            $('detalleContenido').hidden = false;

            if (responderDirectamente) {
                if (puedeResponder()) iniciarRespuesta();
                else mensaje('detalleMensaje', 'Este presupuesto no admite una respuesta.', true);
            }

            return true;

        } catch (error) {
            if (modal.open && consultaActual === consultaDetalle) {
                detalleActual = null;
                actualizarAcciones();
                mensaje('detalleMensaje', error.message, true);
            }

            return false;
        }
    }

    // CANCELACIÓN Y CIERRE DEL MODAL

    function confirmarDescarte() {
        if (modo === 'revision') {
            return window.confirm('¿Descartar los cambios de la revisión?');
        }

        if (modo === 'respuesta' && $('respuestaTexto').value.trim()) {
            return window.confirm('¿Descartar el mensaje de respuesta?');
        }

        return true;
    }

    function cancelarEdicion() {
        if (guardando || !confirmarDescarte()) return;
        const volverAlBorrador = modo === 'revision' && Boolean(borradorRespuesta);
        cambiarModo('detalle');
        if (volverAlBorrador) iniciarRespuesta();
    }

    function cerrarDetalle() {
        if (!guardando && confirmarDescarte()) modal?.close();
    }
    $('revisarPresupuesto').addEventListener('click', iniciarRevision);
    $('respuestaRevisar').addEventListener('click', iniciarRevision);
    $('cancelarRevision').addEventListener('click', cancelarEdicion);
    $('revisionProductos').addEventListener('click', evento => {
        const boton = evento.target.closest('[data-paso]');
        if (!boton || guardando) return;
        const campo = boton.closest('.presupuesto-cantidad-pasos').querySelector('input');
        campo.value = Math.min(Number(campo.max), Math.max(0, Math.trunc(Number(campo.value)) + Number(boton.dataset.paso)));
        actualizarTotalesRevision();
    });
    $('revisionForm').addEventListener('input', actualizarTotalesRevision);
    $('revisionForm').addEventListener('submit', guardarRevision);

    $('responderPresupuesto').addEventListener('click', iniciarRespuesta);
    $('cancelarRespuesta').addEventListener('click', cancelarEdicion);
    $('respuestaTexto').addEventListener('input', actualizarContador);
    $('respuestaPublicar').addEventListener('change', actualizarCanal);
    $('respuestaDecision').addEventListener('change', actualizarDecision);
    $('respuestaForm').addEventListener('submit', guardarRespuesta);

    Object.entries(accionesEstado).forEach(([destino, accion]) => {
        $(accion.boton).addEventListener('click', () => iniciarCambioEstado(destino));
    });

    $('cancelarEstado').addEventListener('click', cancelarEdicion);
    $('estadoForm').addEventListener('submit', guardarEstado);

    $('cerrarPresupuesto').addEventListener('click', cerrarDetalle);
    $('finalizarDetalle').addEventListener('click', cerrarDetalle);

    modal.addEventListener('cancel', evento => {
        evento.preventDefault();
        cerrarDetalle();
    });

    modal.addEventListener('close', () => {
        consultaDetalle++;
        detalleActual = null;
        borradorRespuesta = null;
        cambiarModo('detalle');
        renderizarRespuestaRegistrada(null);
    });

    return { abrirDetalle: (...args) => { if (!guardando) return abrirDetalle(...args); } };
}
