document.addEventListener('DOMContentLoaded', () => {
    const $ = id => document.getElementById(id);
    const modal = $('presupuestoModal');
    const API = '/admin/api/presupuestos';

    const estado = { presupuestos: [], pagina: 1, porPagina: 15 };
    let consultaDetalle = 0, detalleActual = null;
    let modo = 'detalle', guardando = false, nuevoEstado = null;

    const filtros = ['buscarPresupuesto', 'filtroCliente', 'filtroEstado'].map($);

    const estadosBase = [
        { codigo: 'pendiente', nombre: 'Pendiente' },
        { codigo: 'en_revision', nombre: 'En revisión' },
        { codigo: 'respondido', nombre: 'Respondido' },
        { codigo: 'listo', nombre: 'Listo para retiro o envío' },
        { codigo: 'finalizado', nombre: 'Finalizado' },
        { codigo: 'cancelado', nombre: 'Cancelado' }
    ];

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
            aviso: 'Esta operación no reserva ni descuenta existencias y todavía no notifica al cliente.',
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

    const moneda = new Intl.NumberFormat('es-AR', {
        style: 'currency', currency: 'ARS',
        minimumFractionDigits: 2, maximumFractionDigits: 2
    });

    const fecha = new Intl.DateTimeFormat('es-AR', {
        dateStyle: 'short', timeStyle: 'short'
    });

    // UTILIDADES

    const normalizar = valor => String(valor ?? '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .trim().toLowerCase();

    const escapar = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;'
    })[c]);

    const numeroSolicitud = id => `#${String(id).padStart(6, '0')}`;

    const claseEstado = codigo =>
        estadosBase.some(e => e.codigo === codigo) ? codigo : '';

    const nombreEstado = codigo =>
        estadosBase.find(e => e.codigo === codigo)?.nombre || codigo;

    const texto = (id, valor) => { $(id).textContent = valor; };

    function mensaje(id, contenido = '', error = false) {
        texto(id, contenido);
        $(id).classList.toggle('error', error);
    }

    function formatearFecha(valor) {
        const dato = new Date(valor);
        return !valor || Number.isNaN(dato.getTime())
            ? 'Sin fecha' : fecha.format(dato);
    }

    function renderizarColeccion(id, datos, crear) {
        const fragmento = document.createDocumentFragment();
        datos.forEach(item => fragmento.appendChild(crear(item)));
        $(id).replaceChildren(fragmento);
    }

    const precioValido = valor => /^\d{1,10}(\.\d{1,2})?$/.test(valor);

    function precioCentavos(valor) {
        const [entero, decimal = ''] = String(valor).split('.');
        return BigInt(entero) * 100n + BigInt(decimal.padEnd(2, '0'));
    }

    function formatearCentavos(centavos) {
        const decimal = String(centavos % 100n).padStart(2, '0');

        return moneda.formatToParts(centavos / 100n)
            .map(p => p.type === 'fraction' ? decimal : p.value).join('');
    }

    const unidadesSolicitadas = productos =>
        productos.reduce((total, p) => total + Number(p.cantidad), 0);

    const revisionCompleta = p =>
        p.cantidad_confirmada != null && p.precio_confirmado != null;

    function cantidadMaxima(p) {
        return p.activo
            ? Math.max(0, Math.min(Number(p.cantidad), Number(p.stock_actual)))
            : 0;
    }

    const stockModificado = productos =>
        productos.some(p => Number(p.cantidad_confirmada) > cantidadMaxima(p));

    function resumenConfirmado(productos) {
        return productos.reduce((resumen, p) => {
            const cantidad = Number(p.cantidad_confirmada);
            resumen.unidades += cantidad;
            resumen.total += BigInt(cantidad) * precioCentavos(p.precio_confirmado);
            return resumen;
        }, { unidades: 0, total: 0n });
    }

    // CONSULTAS A LA API

    async function consultar(url, metodo = 'GET', datos = null) {
        const opciones = {
            method: metodo,
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json' }
        };

        if (metodo !== 'GET') {
            const csrf = document.querySelector('meta[name="csrf-token"]')?.content;

            if (!csrf) throw new Error('No se encontró el token de seguridad.');

            opciones.headers['Content-Type'] = 'application/json';
            opciones.body = JSON.stringify({ ...datos, _csrf: csrf });
        }

        const respuesta = await fetch(url, opciones);

        if (respuesta.redirected || respuesta.status === 401) {
            window.location.href = '/login';
            throw new Error('La sesión ha expirado.');
        }

        if (respuesta.status === 403) {
            throw new Error('Acceso no autorizado o sesión de seguridad inválida.');
        }

        const resultado = await respuesta.json().catch(() => null);

        if (!respuesta.ok || !resultado?.ok) {
            throw new Error(resultado?.mensaje || 'No se pudo realizar la operación.');
        }

        return resultado.datos;
    }

    // ESTADÍSTICAS Y FILTROS

    function actualizarEstadisticas(datos) {
        const campos = {
            statTotal: 'total',
            statPendientes: 'pendientes',
            statRevision: 'en_revision',
            statRespondidos: 'respondidos',
            statListos: 'listos',
            statFinalizados: 'finalizados',
            statCancelados: 'cancelados'
        };

        Object.entries(campos).forEach(([id, campo]) => {
            if ($(id)) texto(id, Number(datos[campo] || 0));
        });
    }

    function cargarEstados(estados) {
        const select = $('filtroEstado');
        const seleccionado = select.value;

        select.replaceChildren(new Option('Todos', ''));
        estados.forEach(e => select.add(new Option(e.nombre, e.codigo)));

        select.value = estados.some(e => e.codigo === seleccionado)
            ? seleccionado : '';

        renderizar();
    }

    function filtrarPresupuestos() {
        const busqueda = normalizar(filtros[0].value);
        const tipo = filtros[1].value, estadoFiltro = filtros[2].value;

        return estado.presupuestos.filter(p =>
            [p.id, numeroSolicitud(p.id), p.cliente, p.usuario, p.email]
                .some(v => normalizar(v).includes(busqueda)) &&
            (!tipo || p.tipo_cliente === tipo) &&
            (!estadoFiltro || p.estado_codigo === estadoFiltro)
        );
    }

    // TABLA DE PRESUPUESTOS

    function crearFila(p) {
        const fila = document.createElement('tr');
        const registrado = p.tipo_cliente === 'registrado';
        const nombre = registrado ? p.usuario || p.cliente : p.cliente;
        const habilitado = p.estado_codigo === 'en_revision';

        fila.innerHTML = `
            <td class="presupuesto-numero">${escapar(numeroSolicitud(p.id))}</td>
            <td>
                <div class="presupuesto-cliente">
                    <strong>${escapar(nombre)}</strong>
                    <small>${escapar(p.email)}</small>
                </div>
            </td>
            <td>
                <span class="presupuesto-tipo ${registrado ? 'registrado' : 'invitado'}">
                    ${registrado ? 'Registrado' : p.tipo_cliente === 'taller' ? 'Cliente del taller' : 'Invitado'}
                </span>
            </td>
            <td>${escapar(formatearFecha(p.creado_en))}</td>
            <td>
                <span class="presupuesto-estado ${claseEstado(p.estado_codigo)}">
                    ${escapar(p.estado)}
                </span>
            </td>
            <td>
                <div class="presupuesto-acciones">
                    <button type="button" class="presupuesto-btn"
                        data-accion="detalle" data-id="${escapar(p.id)}">
                        Ver detalle
                    </button>
                    <button type="button" class="presupuesto-btn"
                        data-accion="responder" data-id="${escapar(p.id)}"
                        ${habilitado ? '' : 'disabled'}
                        title="${habilitado ? 'Responder presupuesto' : 'Requiere revisión previa'}">
                        Responder
                    </button>
                </div>
            </td>`;

        return fila;
    }

    function renderizar() {
        const filtrados = filtrarPresupuestos();
        const paginas = Math.max(1, Math.ceil(filtrados.length / estado.porPagina));

        estado.pagina = Math.max(1, Math.min(estado.pagina, paginas));

        const inicio = (estado.pagina - 1) * estado.porPagina;

        renderizarColeccion('tablaPresupuestos',
            filtrados.slice(inicio, inicio + estado.porPagina), crearFila);

        $('presupuestosVacio').hidden = filtrados.length !== 0;

        texto('presupuestosCantidad',
            `${filtrados.length} de ${estado.presupuestos.length} solicitudes`);

        texto('paginaActual', `${estado.pagina} / ${paginas}`);

        $('paginaAnterior').disabled = estado.pagina === 1;
        $('paginaSiguiente').disabled = estado.pagina === paginas;
    }

    async function cargarPresupuestos() {
        mensaje('presupuestosMensaje', 'Cargando solicitudes...');

        try {
            const datos = await consultar(API);

            if (!Array.isArray(datos.presupuestos)) {
                throw new Error('La API no devolvió un listado válido.');
            }

            estado.presupuestos = datos.presupuestos;
            actualizarEstadisticas(datos.estadisticas || {});
            renderizar();
            mensaje('presupuestosMensaje');

        } catch (error) {
            console.error('Error al cargar presupuestos:', error);
            mensaje('presupuestosMensaje', error.message, true);
            return false;
        }

        try {
            const datos = await consultar(`${API}/estados`);
            const estados = Array.isArray(datos) ? datos : datos.estados;

            if (!Array.isArray(estados)) {
                throw new Error('Listado de estados no válido.');
            }

            cargarEstados(estados);

        } catch (error) {
            console.error('Error al cargar estados:', error);
            cargarEstados(estadosBase);

            mensaje('presupuestosMensaje',
                'Solicitudes cargadas. Se utilizan los estados predeterminados.');
        }

        return true;
    }

    // PRODUCTOS Y DISPONIBILIDAD

    function obtenerDisponibilidad(p) {
        const stock = Number(p.stock_actual), cantidad = Number(p.cantidad);

        if (!p.activo) return { clase: 'agotado', texto: 'Producto desactivado' };
        if (stock <= 0) return { clase: 'agotado', texto: 'Sin stock disponible' };

        return stock < cantidad
            ? { clase: 'parcial', texto: `Stock insuficiente: ${stock} disponibles` }
            : { clase: 'disponible', texto: `${stock} unidades disponibles` };
    }

    function mostrarDisponibilidad(id, unidades, solicitadas, valido = true) {
        let clase = 'agotado', contenido = 'Sin unidades confirmadas';

        if (!valido) {
            contenido = 'Revisá las cantidades y los precios ingresados.';
        } else if (unidades === solicitadas && solicitadas > 0) {
            clase = 'disponible';
            contenido = 'Disponibilidad completa';
        } else if (unidades > 0) {
            clase = 'parcial';
            contenido = `Disponibilidad parcial: ${unidades} de ${solicitadas} unidades`;
        }

        $(id).className = `presupuesto-disponibilidad ${clase}`;
        texto(id, contenido);
    }

    function crearProductoDetalle(p) {
        const tarjeta = document.createElement('article');
        tarjeta.className = 'presupuesto-detalle-producto';

        const cantidad = Number(p.cantidad);
        const original = Number(p.precio_unitario);
        const actual = Number(p.precio_actual);
        const disponibilidad = obtenerDisponibilidad(p);

        const imagenValida =
            /^\/imgs\/productos\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i
                .test(p.imagen || '');

        const subtotal = BigInt(cantidad) * precioCentavos(p.precio_unitario);

        tarjeta.innerHTML = `
            <div class="presupuesto-detalle-identidad">
                <div class="presupuesto-detalle-imagen">
                    ${imagenValida
                        ? `<img src="${escapar(p.imagen)}" alt="${escapar(p.nombre)}">`
                        : '<span>📦</span>'}
                </div>
                <div>
                    <h4>${escapar(p.nombre)}</h4>
                    <p>${escapar(p.codigo)} · ${escapar(p.marca)}</p>
                    <span class="presupuesto-disponibilidad ${disponibilidad.clase}">
                        ${escapar(disponibilidad.texto)}
                    </span>
                </div>
            </div>
            <div class="presupuesto-detalle-datos">
                <div>
                    <span>Cantidad solicitada</span>
                    <strong>${cantidad}</strong>
                </div>
                <div>
                    <span>Precio original unitario</span>
                    <strong>${moneda.format(original)}</strong>
                </div>
                <div>
                    <span>Precio actual unitario</span>
                    <strong class="${actual !== original ? 'presupuesto-precio-modificado' : ''}">
                        ${moneda.format(actual)}
                    </strong>
                </div>
                <div>
                    <span>Subtotal solicitado</span>
                    <strong>${formatearCentavos(subtotal)}</strong>
                </div>
            </div>`;

        if (revisionCompleta(p)) {
            const confirmadas = Number(p.cantidad_confirmada);
            const precio = precioCentavos(p.precio_confirmado);

            tarjeta.insertAdjacentHTML('beforeend', `
                <div class="presupuesto-confirmado">
                    <div>
                        <span>Cantidad confirmada</span>
                        <strong>${confirmadas}</strong>
                    </div>
                    <div>
                        <span>Precio confirmado</span>
                        <strong>${formatearCentavos(precio)}</strong>
                    </div>
                    <div>
                        <span>Subtotal confirmado</span>
                        <strong>${formatearCentavos(BigInt(confirmadas) * precio)}</strong>
                    </div>
                </div>`);
        }

        const imagen = tarjeta.querySelector('img');

        if (imagen) {
            const fallback = () => {
                const icono = document.createElement('span');
                icono.textContent = '📦';
                imagen.replaceWith(icono);
            };

            imagen.addEventListener('error', fallback, { once: true });
            if (imagen.complete && !imagen.naturalWidth) fallback();
        }

        return tarjeta;
    }

    function renderizarProductosDetalle(productos) {
        const unidades = unidadesSolicitadas(productos);

        const total = productos.reduce((suma, p) =>
            suma + BigInt(p.cantidad) * precioCentavos(p.precio_unitario), 0n);

        renderizarColeccion('detalleProductos', productos, crearProductoDetalle);

        texto('detalleCantidad', `${productos.length} productos · ${unidades} unidades`);
        texto('detalleTotal', formatearCentavos(total));
    }

    // HISTORIAL

    function renderizarHistorial(historial) {
        renderizarColeccion('detalleHistorial', historial, item => {
            const registro = document.createElement('article');
            registro.className = 'presupuesto-historial-item';

            registro.innerHTML = `
                <span class="presupuesto-estado ${claseEstado(item.codigo)}">
                    ${escapar(item.estado)}
                </span>
                <small>${escapar(formatearFecha(item.creado_en))}</small>
                <small>Responsable: ${escapar(item.responsable || 'Sin usuario asociado')}</small>`;

            return registro;
        });

        if (!historial.length) {
            texto('detalleHistorial', 'No hay estados registrados.');
        }
    }

    // PERMISOS Y MODOS DEL MODAL

    function puedeRevisar() {
        return Boolean(detalleActual?.productos.length &&
            ['pendiente', 'en_revision'].includes(detalleActual.presupuesto.estado_codigo));
    }

    function puedeResponder() {
        return Boolean(detalleActual?.productos.length &&
            detalleActual.presupuesto.estado_codigo === 'en_revision' &&
            !detalleActual.respuesta &&
            detalleActual.productos.every(revisionCompleta));
    }

    function puedeCambiarEstado(destino) {
        const actual = detalleActual?.presupuesto.estado_codigo;
        return Boolean(transiciones[actual]?.includes(destino));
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

        $('revisionForm').querySelectorAll('input')
            .forEach(input => { input.disabled = bloqueado; });

        $('respuestaTexto').disabled = bloqueado;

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
                <label>
                    Cantidad confirmada
                    <input type="number" class="revision-cantidad"
                        min="0" max="${maximo}" step="1" value="${cantidad}" required>
                    <small>Máximo disponible: ${maximo}</small>
                </label>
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
        if (!puedeRevisar() || guardando || modo !== 'detalle') return;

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
            stockModificado(detalleActual?.productos || []);
    }

    function renderizarRespuestaRegistrada(respuesta) {
        $('respuestaRegistrada').hidden = !respuesta;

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

        texto('respuestaDestinatario',
            registrado ? p.usuario || p.cliente : p.cliente || 'No informado');

        texto('respuestaCanal',
            'Registro interno (no se envía automáticamente)');

        renderizarColeccion('respuestaProductos', productos, crearProductoDetalle);

        const { unidades, total } = resumenConfirmado(productos);

        texto('respuestaCantidad', unidades);
        texto('respuestaTotal', formatearCentavos(total));

        mostrarDisponibilidad('respuestaDisponibilidad',
            unidades, unidadesSolicitadas(productos));

        if (stockModificado(productos)) {
            mensaje('respuestaMensaje',
                'La disponibilidad cambió. Cancelá la respuesta y actualizá la revisión.', true);
        }

        actualizarContador();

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

        if (stockModificado(detalleActual.productos)) {
            mensaje('respuestaMensaje',
                'La disponibilidad cambió. Actualizá la revisión antes de responder.', true);
            return;
        }

        if (!window.confirm(
            '¿Registrar la respuesta? El presupuesto cambiará a Respondido y no podrá volver a editarse desde la revisión.'
        )) return;

        await guardarOperacion(
            'respuesta', 'POST',
            { mensaje: contenido },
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

        try {
            cambiarModo('detalle');

            const actualizado = await abrirDetalle(id);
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
        }
    }

    // DETALLE DEL PRESUPUESTO

    async function abrirDetalle(id, responderDirectamente = false) {
        if (!modal) {
            mensaje('presupuestosMensaje', 'No se encontró el modal de detalle.', true);
            return false;
        }

        const consultaActual = ++consultaDetalle;
        detalleActual = null;

        cambiarModo('detalle');
        renderizarRespuestaRegistrada(null);

        texto('detalleTitulo', `Solicitud ${numeroSolicitud(id)}`);
        $('detalleContenido').hidden = true;

        mensaje('detalleMensaje', 'Cargando información del presupuesto...');

        if (!modal.open) modal.showModal();

        try {
            const datos = await consultar(`${API}/${id}`);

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
                detalleEstado: p.estado,
                detalleObservaciones: p.observaciones || 'Sin observaciones.'
            };

            Object.entries(campos).forEach(([id, valor]) => texto(id, valor));

            $('detalleEstado').className =
                `presupuesto-estado ${claseEstado(p.estado_codigo)}`;

            renderizarProductosDetalle(datos.productos);
            renderizarHistorial(datos.historial);
            renderizarRespuestaRegistrada(datos.respuesta);

            detalleActual = datos;

            texto('revisarPresupuesto', p.estado_codigo === 'en_revision'
                ? 'Editar revisión' : 'Revisar presupuesto');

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
        if (!guardando && confirmarDescarte()) cambiarModo('detalle');
    }

    function cerrarDetalle() {
        if (!guardando && confirmarDescarte()) modal?.close();
    }

    // EVENTOS

    filtros.forEach(elemento => {
        elemento.addEventListener(elemento.tagName === 'INPUT' ? 'input' : 'change', () => {
            estado.pagina = 1;
            renderizar();
        });
    });

    $('limpiarFiltros').addEventListener('click', () => {
        filtros.forEach(elemento => { elemento.value = ''; });
        estado.pagina = 1;
        renderizar();
    });

    $('paginaAnterior').addEventListener('click', () => {
        estado.pagina--;
        renderizar();
    });

    $('paginaSiguiente').addEventListener('click', () => {
        estado.pagina++;
        renderizar();
    });

    $('tablaPresupuestos').addEventListener('click', evento => {
        const boton = evento.target.closest('[data-accion][data-id]');
        if (!boton || boton.disabled || guardando) return;

        const id = Number(boton.dataset.id);
        if (!Number.isSafeInteger(id) || id <= 0) return;

        abrirDetalle(id, boton.dataset.accion === 'responder');
    });

    $('revisarPresupuesto').addEventListener('click', iniciarRevision);
    $('cancelarRevision').addEventListener('click', cancelarEdicion);
    $('revisionForm').addEventListener('input', actualizarTotalesRevision);
    $('revisionForm').addEventListener('submit', guardarRevision);

    $('responderPresupuesto').addEventListener('click', iniciarRespuesta);
    $('cancelarRespuesta').addEventListener('click', cancelarEdicion);
    $('respuestaTexto').addEventListener('input', actualizarContador);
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
        cambiarModo('detalle');
        renderizarRespuestaRegistrada(null);
    });

    // INICIALIZACIÓN

    cargarPresupuestos();
});