document.addEventListener('DOMContentLoaded', () => {
    const $ = id => document.getElementById(id);
    const on = (id, evento, fn) => $(id).addEventListener(evento, fn);
    const html = (id, contenido = '') => $(id).innerHTML = contenido;
    const texto = (id, valor) => $(id).textContent = valor;
    const csrf = document.querySelector('meta[name="csrf-token"]').content;
    const API = '/admin/api/ordenes';

    const estado = {
        ordenes: [], detalle: null, pagina: 1,
        porPagina: 12, ocupado: false
    };

    const repuestos = {
        disponibles: [], seleccionado: null, registrados: []
    };

    const FORMATOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
    const MAXIMO_FOTO = 5 * 1024 * 1024;
    let fotoPreviewURL = null;

    const estados = {
        pendiente: 'Pendiente',
        diagnostico: 'Diagnóstico',
        en_proceso: 'En proceso',
        esperando_repuestos: 'Esperando repuestos',
        listo: 'Listo',
        entregado: 'Entregado',
        cancelado: 'Cancelado'
    };

    const tipos = {
        reparacion: 'Reparación',
        mantenimiento: 'Mantenimiento',
        diagnostico: 'Diagnóstico'
    };

    const transiciones = {
        pendiente: ['diagnostico', 'cancelado'],
        diagnostico: ['en_proceso', 'esperando_repuestos', 'cancelado'],
        en_proceso: ['esperando_repuestos', 'listo', 'cancelado'],
        esperando_repuestos: ['en_proceso', 'cancelado'],
        listo: ['entregado'],
        entregado: [],
        cancelado: []
    };

    // UTILIDADES

    const entidades = {
        '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;'
    };

    const escapar = valor =>
        String(valor ?? '').replace(/[&<>"']/g, c => entidades[c]);

    const normalizar = valor =>
        String(valor ?? '').normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    const numero = id => `TR-${String(id).padStart(4, '0')}`;

    const formatoMoneda = new Intl.NumberFormat('es', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    const moneda = valor => '$ ' + formatoMoneda.format(Number(valor || 0));
    const fecha = valor => valor ? new Date(valor).toLocaleString('es') : '—';

    const fechaCorta = valor => valor
        ? String(valor).slice(0, 10).split('-').reverse().join('/')
        : '—';

    const mismaId = (a, b) => String(a) === String(b);
    const actual = () => estado.detalle?.orden;
    const esActual = id => actual() && mismaId(actual().id, id);

    const editable = orden =>
        Boolean(orden && !['listo', 'entregado', 'cancelado'].includes(orden.estado));

    const permiteDevolucion = orden => editable(orden) || orden?.estado === 'cancelado';

    const permiteFoto = orden =>
        Boolean(orden && !['entregado', 'cancelado'].includes(orden.estado));

    const disponible = () => !estado.ocupado && Boolean(actual());
    const formulario = form => Object.fromEntries(new FormData(form));

    const etiqueta = valor => `
        <span class="orden-estado ${escapar(valor)}">
            ${escapar(estados[valor] || valor)}
        </span>`;

    const campo = (nombre, valor) => `
        <div class="cliente-dato">
            <small>${escapar(nombre)}</small>
            <strong>${escapar(valor ?? '—')}</strong>
        </div>`;

    const opcion = (valor, nombre) =>
        `<option value="${escapar(valor)}">${escapar(nombre)}</option>`;

    const opciones = (inicial, items) =>
        opcion('', inicial) +
        items.map(([valor, nombre]) => opcion(valor, nombre)).join('');

    const vacio = (clase, contenido) =>
        `<div class="${clase}">${escapar(contenido)}</div>`;

    const fila = (nombre, valor) => `
        <div class="orden-repuesto-fila">
            <span>${escapar(nombre)}</span>
            <strong>${escapar(valor)}</strong>
        </div>`;

    function mensaje(id, contenido = '', error = false) {
        texto(id, contenido);
        $(id).classList.toggle('error', error);
    }

    function abrir(id) {
        if (!$(id).open) $(id).showModal();
    }

    function cerrar(id) {
        if ($(id).open) $(id).close();
    }

    async function consultar(ruta = '', metodo = 'GET', datos = {}) {
        const opciones = {
            method: metodo,
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json' }
        };

        if (metodo !== 'GET') {
            if (datos instanceof FormData) {
                datos.set('_csrf', csrf);
                opciones.body = datos;
            } else {
                opciones.headers['Content-Type'] = 'application/json';
                opciones.body = JSON.stringify({ ...datos, _csrf: csrf });
            }
        }

        const respuesta = await fetch(API + ruta, opciones);

        if (respuesta.redirected || respuesta.status === 401) {
            location.href = '/login';
            throw new Error('La sesión ha finalizado.');
        }

        const resultado = await respuesta.json().catch(() => null);

        if (!respuesta.ok || !resultado?.ok)
            throw new Error(
                resultado?.mensaje || 'No se pudo completar la operación.'
            );

        return resultado.datos;
    }

    function actualizarAcciones() {
        const orden = actual(), ocupado = estado.ocupado;

        $('editarOrden').disabled = ocupado || !editable(orden);
        $('cambiarEstadoOrden').disabled = ocupado || !transiciones[orden?.estado]?.length;
        $('agregarFotoOrden').disabled = ocupado || !permiteFoto(orden);
        $('agregarRepuestoOrden').disabled = ocupado || !editable(orden);

        document.querySelectorAll('[data-devolver-repuesto]').forEach(b =>
            b.disabled = ocupado || !editable(orden)
        );

        actualizarSubtotalRepuesto();
    }

    async function ejecutar(idMensaje, operacion) {
        if (estado.ocupado) return;

        estado.ocupado = true;
        mensaje(idMensaje);

        const botones = [...document.querySelectorAll(
            '.cliente-modal button, #nuevaOrden'
        )].filter(b => !b.disabled);

        botones.forEach(b => b.disabled = true);

        try {
            await operacion();
        } catch (error) {
            mensaje(idMensaje, error.message, true);
        } finally {
            botones.forEach(b => b.disabled = false);
            estado.ocupado = false;
            actualizarAcciones();
        }
    }

    // LISTADO Y ESTADÍSTICAS

    function barra(valor) {
        const progreso = Math.min(100, Math.max(0, Number(valor) || 0));

        return `
            <div class="orden-progreso">
                <div class="orden-progreso-info">
                    <span>Progreso</span>
                    <strong>${progreso}%</strong>
                </div>
                <div class="orden-barra ${progreso === 100 ? 'completa' : ''}"
                    role="progressbar"
                    aria-label="Progreso de reparación"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow="${progreso}">
                    <span style="width:${progreso}%"></span>
                </div>
            </div>`;
    }

    function tarjeta(o) {
        return `
            <article class="cliente-tarjeta">
                <div class="cliente-tarjeta-footer">
                    <span class="orden-numero">#${numero(o.id)}</span>
                    ${etiqueta(o.estado)}
                </div>

                <div>
                    <h3>${escapar(o.marca)} ${escapar(o.modelo)}</h3>
                    <p>${escapar(o.cliente)}</p>
                    <p>Patente: ${escapar(o.patente || '—')}</p>
                </div>

                <p>${escapar(tipos[o.tipo])}</p>

                ${barra(o.progreso)}

                <p>Técnico: ${escapar(o.tecnico || 'Sin asignar')}</p>
                <p>Entrega estimada: ${escapar(fechaCorta(o.fecha_estimada))}</p>

                <div class="cliente-tarjeta-footer">
                    <strong>${moneda(o.costo_estimado)}</strong>
                    <button type="button" class="cliente-btn"
                        data-orden="${escapar(o.id)}">Ver orden</button>
                </div>
            </article>`;
    }

    function renderizar() {
        const busqueda = normalizar($('buscarOrden').value);
        const filtroEstado = $('filtroEstado').value;
        const filtroTipo = $('filtroTipo').value;

        const ordenes = estado.ordenes.filter(o =>
            normalizar([
                numero(o.id), o.id, o.cliente, o.marca, o.modelo,
                o.patente, o.numero_serie, o.tecnico, o.motivo
            ].join(' ')).includes(busqueda) &&
            (!filtroEstado || o.estado === filtroEstado) &&
            (!filtroTipo || o.tipo === filtroTipo)
        );

        const paginas = Math.max(1, Math.ceil(ordenes.length / estado.porPagina));
        estado.pagina = Math.min(Math.max(estado.pagina, 1), paginas);

        const inicio = (estado.pagina - 1) * estado.porPagina;
        const visibles = ordenes.slice(inicio, inicio + estado.porPagina);

        html('ordenesListado', visibles.length
            ? visibles.map(tarjeta).join('')
            : `<div class="panel-vacio">
                <h3>No se encontraron órdenes</h3>
                <p>Registrá un trabajo o modificá los filtros.</p>
              </div>`
        );

        html('ordenesPaginacion', ordenes.length ? `
            <button type="button" class="cliente-btn"
                data-pagina="${estado.pagina - 1}"
                ${estado.pagina === 1 ? 'disabled' : ''}>Anterior</button>

            <span>Página ${estado.pagina} de ${paginas}
                · ${ordenes.length} órdenes</span>

            <button type="button" class="cliente-btn"
                data-pagina="${estado.pagina + 1}"
                ${estado.pagina === paginas ? 'disabled' : ''}>Siguiente</button>
        ` : '');
    }

    async function cargarOrdenes() {
        const datos = await consultar();
        estado.ordenes = datos.ordenes;

        document.querySelectorAll('[data-stat]').forEach(el =>
            el.textContent = datos.estadisticas[el.dataset.stat] ?? 0
        );

        renderizar();
    }

    // REGISTRO Y EDICIÓN

    async function abrirFormulario(orden = null) {
        const form = $('ordenForm');
        const datos = await consultar('/opciones');
        const vehiculos = [...datos.vehiculos];
        const tecnicos = [...datos.tecnicos];

        form.reset();

        if (orden && !vehiculos.some(v => mismaId(v.id, orden.vehiculo_cliente_id)))
            vehiculos.push({ ...orden, id: orden.vehiculo_cliente_id });

        if (orden?.tecnico_id && !tecnicos.some(t => mismaId(t.id, orden.tecnico_id)))
            tecnicos.push({
                id: orden.tecnico_id,
                nombre: `${orden.tecnico || 'Técnico'} (no disponible)`
            });

        form.elements.vehiculo_cliente_id.innerHTML = opciones(
            'Seleccionar unidad',
            vehiculos.map(v => [
                v.id,
                `${v.cliente} — ${v.marca} ${v.modelo} (${v.patente || v.numero_serie || 'Sin patente'})`
            ])
        );

        form.elements.tecnico_id.innerHTML = opciones(
            'Sin asignar', tecnicos.map(t => [t.id, t.nombre])
        );

        if (orden) {
            Object.entries(orden).forEach(([nombre, valor]) => {
                const el = form.elements.namedItem(nombre);
                if (el) el.value = valor ?? '';
            });

            form.elements.fecha_estimada.value =
                String(orden.fecha_estimada || '').slice(0, 10);
        }

        form.elements.vehiculo_cliente_id.disabled = Boolean(orden);
        $('camposReparacion').hidden = !orden;

        texto('ordenModalTitulo', orden
            ? `Editar #${numero(orden.id)}`
            : 'Nueva orden de trabajo'
        );

        texto('progresoValor', `${form.elements.progreso.value}%`);
        mensaje('ordenFormMensaje');
        abrir('ordenModal');
    }

    $('ordenForm').elements.progreso.addEventListener('input', e =>
        texto('progresoValor', `${e.target.value}%`)
    );

    on('ordenForm', 'submit', e => {
        e.preventDefault();
        const form = e.currentTarget;

        ejecutar('ordenFormMensaje', async () => {
            const { id, ...datos } = formulario(form);

            const orden = await consultar(
                id ? `/${id}` : '',
                id ? 'PUT' : 'POST',
                datos
            );

            cerrar('ordenModal');

            mensaje('ordenesMensaje',
                id ? 'Orden actualizada.' : 'Orden registrada.'
            );

            await refrescarGuardado(orden.id);
        });
    });

    // DETALLE, COSTOS E HISTORIAL

    function renderizarCostos(resumen = null, cargando = false) {
        const orden = actual();
        const datos = resumen || orden;

        const total = resumen
            ? Number(resumen.total_calculado)
            : null;

        const diferencia = resumen
            ? Math.round(Number(resumen.costo_estimado) * 100) -
              Math.round(total * 100)
            : null;

        const espera = cargando ? 'Cargando...' : 'No disponible';

        html('ordenCostos', `
            ${campo('Mano de obra', moneda(datos.mano_obra))}

            ${campo('Total de repuestos',
                resumen ? moneda(resumen.total_repuestos) : espera)}

            ${campo('Costo estimado total', moneda(datos.costo_estimado))}

            ${campo(
                diferencia < 0
                    ? 'Exceso sobre estimación'
                    : 'Diferencia respecto de la estimación',
                diferencia === null
                    ? espera
                    : moneda(Math.abs(diferencia) / 100)
            )}

            <div class="orden-costo-total campo-completo">
                <span>Total calculado</span>
                <strong>${total === null ? espera : moneda(total)}</strong>
            </div>
        `);
    }

    function renderizarDetalle() {
        const { orden: o, historial } = estado.detalle;

        texto('ordenDetalleTitulo', `Orden #${numero(o.id)}`);

        const campos = [
            ['Cliente', o.cliente],
            ['Teléfono', o.cliente_telefono],
            ['Patente', o.patente],
            ['Número de serie', o.numero_serie],
            ['Año', o.anio],
            ['Tipo de trabajo', tipos[o.tipo]],
            ['Técnico', o.tecnico || 'Sin asignar'],
            ['Registrado por', o.responsable],
            ['Fecha de ingreso', fecha(o.creado_en)],
            ['Entrega estimada', fechaCorta(o.fecha_estimada)],
            ['Finalización', fecha(o.fecha_finalizacion)]
        ];

        html('ordenDetalleDatos', `
            <div class="clientes-encabezado">
                <h2>${escapar(o.marca)} ${escapar(o.modelo)}</h2>
                ${etiqueta(o.estado)}
            </div>

            ${barra(o.progreso)}

            <div class="cliente-detalle-grid">
                ${campos.map(([n, v]) => campo(n, v)).join('')}
            </div>
        `);

        html('ordenReparacion', [
            ['Motivo de ingreso', o.motivo],
            ['Diagnóstico', o.diagnostico],
            ['Trabajo realizado', o.trabajo_realizado]
        ].map(([titulo, contenido]) => `
            <div class="orden-texto">
                <strong>${titulo}</strong>
                <p>${escapar(contenido || 'Sin registrar.')}</p>
            </div>
        `).join(''));

        renderizarCostos(null, true);

        html('ordenHistorial', historial.length ? historial.map(e => `
            <article class="orden-evento">
                <strong>${escapar(
                    e.estado_anterior === e.estado_nuevo
                        ? 'Información actualizada'
                        : estados[e.estado_nuevo] || e.estado_nuevo
                )}</strong>

                <p>${escapar(e.observaciones || 'Cambio de estado.')}</p>
                <p>Progreso: ${escapar(e.progreso ?? '—')}%</p>

                <small>
                    ${escapar(e.usuario)} · ${escapar(fecha(e.creado_en))}
                </small>
            </article>
        `).join('') : '<p>No hay movimientos registrados.</p>');

        actualizarAcciones();
    }

    async function abrirDetalle(id) {
        estado.detalle = await consultar(`/${id}`);
        mensaje('ordenDetalleMensaje');

        renderizarDetalle();
        abrir('ordenDetalleModal');

        await Promise.all([
            cargarFotos(id),
            cargarRepuestos(id)
        ]);
    }

    async function refrescarGuardado(id) {
        const resultados = await Promise.allSettled([
            cargarOrdenes(),
            abrirDetalle(id)
        ]);

        if (resultados[0].status === 'rejected')
            mensaje('ordenesMensaje',
                'Cambios guardados. Actualizá la página.', true);

        if (resultados[1].status === 'rejected') {
            mensaje('ordenesMensaje',
                'Cambios guardados. Volvé a abrir la orden.', true);

            mensaje('ordenDetalleMensaje',
                'Cambios guardados. Cerrá y volvé a abrir la orden.', true);
        }
    }

    // CAMBIO DE ESTADO

    on('cambiarEstadoOrden', 'click', () => {
        if (!disponible() || !transiciones[actual().estado]?.length) return;

        const orden = actual();
        const form = $('ordenEstadoForm');

        form.reset();

        texto('ordenEstadoActual', estados[orden.estado]);

        form.elements.estado.innerHTML = opciones(
            'Seleccionar estado',
            transiciones[orden.estado].map(v => [v, estados[v]])
        );

        mensaje('ordenEstadoMensaje');
        abrir('ordenEstadoModal');
    });

    on('ordenEstadoForm', 'submit', e => {
        e.preventDefault();

        if (!disponible()) return;

        const datos = formulario(e.currentTarget);
        const id = actual().id;

        ejecutar('ordenEstadoMensaje', async () => {
            if (datos.estado === 'cancelado' && !datos.observaciones.trim())
                throw new Error('Ingresá el motivo de cancelación.');

            if (['cancelado', 'entregado', 'listo'].includes(datos.estado) &&
                !confirm(datos.estado === 'cancelado'
                    ? '¿Cancelar esta orden? El stock no cambia automáticamente. Devolvé solo los repuestos que vuelvan físicamente al inventario.'
                    : `¿Confirmar estado "${estados[datos.estado]}"?`))
                return;

            await consultar(`/${id}/estado`, 'PATCH', datos);

            cerrar('ordenEstadoModal');
            await refrescarGuardado(id);
        });
    });

    // EVIDENCIA FOTOGRÁFICA

    function renderizarFotos(id, fotos) {
        texto('ordenFotosCantidad',
            `${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}`);

        html('ordenFotosGaleria', fotos.length ? fotos.map(f => {
            const url = `${API}/${encodeURIComponent(id)}/fotos/${encodeURIComponent(f.id)}/imagen`;

            return `
                <article class="orden-foto-card">
                    <a href="${escapar(url)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Ver fotografía completa">

                        <img src="${escapar(url)}"
                            alt="${escapar(f.descripcion || 'Evidencia fotográfica')}"
                            loading="lazy">
                    </a>

                    <div class="orden-foto-info">
                        <strong>${escapar(f.descripcion || 'Sin descripción')}</strong>
                        <span>${escapar(f.usuario)}</span>
                        <span>${escapar(fecha(f.creado_en))}</span>
                    </div>
                </article>`;
        }).join('') : vacio(
            'orden-fotos-vacio', 'Todavía no hay fotografías registradas.'
        ));
    }

    async function cargarFotos(id) {
        texto('ordenFotosCantidad', '—');

        html('ordenFotosGaleria',
            vacio('orden-fotos-vacio', 'Cargando fotografías...'));

        mensaje('ordenFotosMensaje');

        try {
            const fotos = await consultar(`/${id}/fotos`);

            if (esActual(id))
                renderizarFotos(id, fotos);

        } catch (error) {
            if (!esActual(id)) return;

            html('ordenFotosGaleria');
            mensaje('ordenFotosMensaje', error.message, true);
        }
    }

    function validarFoto(archivo) {
        if (!archivo)
            throw new Error('Seleccioná una fotografía.');

        if (!FORMATOS_FOTO.includes(archivo.type))
            throw new Error('Solo se permiten imágenes JPEG, PNG o WebP.');

        if (archivo.size > MAXIMO_FOTO)
            throw new Error('La fotografía supera los 5 MB.');

        if (!archivo.size)
            throw new Error('La fotografía está vacía.');
    }

    function limpiarPreviewFoto() {
        if (fotoPreviewURL) URL.revokeObjectURL(fotoPreviewURL);

        fotoPreviewURL = null;
        $('ordenFotoImagen').removeAttribute('src');
        $('ordenFotoPreview').hidden = true;
    }

    function limpiarFoto() {
        $('ordenFotoForm').reset();
        limpiarPreviewFoto();
        mensaje('ordenFotoMensaje');
    }

    on('ordenFotoArchivo', 'change', e => {
        limpiarPreviewFoto();
        mensaje('ordenFotoMensaje');

        const archivo = e.target.files[0];
        if (!archivo) return;

        try {
            validarFoto(archivo);

            fotoPreviewURL = URL.createObjectURL(archivo);

            $('ordenFotoImagen').src = fotoPreviewURL;
            $('ordenFotoPreview').hidden = false;

        } catch (error) {
            e.target.value = '';
            mensaje('ordenFotoMensaje', error.message, true);
        }
    });

    on('agregarFotoOrden', 'click', () => {
        if (!disponible() || !permiteFoto(actual())) return;

        limpiarFoto();
        abrir('ordenFotoModal');
    });

    on('ordenFotoForm', 'submit', e => {
        e.preventDefault();

        if (!disponible() || !permiteFoto(actual())) return;

        const id = actual().id;
        const form = e.currentTarget;

        ejecutar('ordenFotoMensaje', async () => {
            validarFoto(form.elements.foto.files[0]);

            await consultar(`/${id}/fotos`, 'POST', new FormData(form));

            cerrar('ordenFotoModal');
            await cargarFotos(id);

            if (!$('ordenFotosMensaje').classList.contains('error'))
                mensaje('ordenFotosMensaje', 'Fotografía guardada correctamente.');
        });
    });

    on('ordenFotoModal', 'close', limpiarFoto);

    // REPUESTOS UTILIZADOS

    function renderizarRepuestos(datos) {
        const { repuestos: items, resumen } = datos;

        repuestos.registrados = items;
        renderizarCostos(resumen);

        texto('ordenRepuestosCantidad', `${items.length} registros`);
        texto('ordenRepuestosTotal', moneda(resumen.total_repuestos));

        html('ordenRepuestosListado', items.length ? items.map(r => `
            <article class="orden-repuesto-card">

                <strong>${escapar(r.nombre)}</strong>
                <small>${escapar(r.codigo)} · ${escapar(r.marca)}</small>

                <div class="orden-repuesto-fila">
                    <p>${escapar(r.cantidad)} × ${moneda(r.precio_unitario)}</p>
                    <strong>${moneda(r.subtotal)}</strong>
                </div>

                <small>
                    ${escapar(r.usuario)} · ${escapar(fecha(r.creado_en))}
                </small>

                ${permiteDevolucion(actual()) ? `
                    <button type="button"
                        class="cliente-btn orden-repuesto-devolver"
                        data-devolver-repuesto="${escapar(r.id)}">
                        Devolver repuesto
                    </button>
                ` : ''}
            </article>
        `).join('') : vacio(
            'orden-repuestos-vacio', 'Todavía no se registraron repuestos.'
        ));

        actualizarAcciones();
    }

    async function cargarRepuestos(id) {
        repuestos.registrados = [];

        html('ordenRepuestosListado');
        texto('ordenRepuestosCantidad', '—');
        texto('ordenRepuestosTotal', '—');

        mensaje('ordenRepuestosMensaje', 'Cargando repuestos...');

        try {
            const datos = await consultar(`/${id}/repuestos`);

            if (!esActual(id)) return;

            renderizarRepuestos(datos);
            mensaje('ordenRepuestosMensaje');

        } catch (error) {
            if (!esActual(id)) return;

            renderizarCostos();
            mensaje('ordenRepuestosMensaje', error.message, true);
        }
    }

    // SELECTOR Y REGISTRO DE REPUESTOS

    function renderizarDisponibles() {
        const busqueda = normalizar($('buscarRepuestoOrden').value);

        const items = repuestos.disponibles.filter(r =>
            normalizar([
                r.codigo, r.nombre, r.marca, r.categoria, r.ubicacion
            ].join(' ')).includes(busqueda)
        );

        html('ordenRepuestosDisponibles', items.length ? items.map(r => {
            const elegido = mismaId(repuestos.seleccionado?.id, r.id);

            return `
                <button type="button"
                    class="orden-repuesto-opcion ${elegido ? 'seleccionado' : ''}"
                    data-repuesto="${escapar(r.id)}"
                    aria-pressed="${elegido}">

                    <strong>${escapar(r.nombre)}</strong>
                    <small>${escapar(r.codigo)} · ${escapar(r.marca)}</small>

                    <div class="orden-repuesto-fila">

                        <span class="orden-repuesto-stock ${
                            Number(r.stock) <= Number(r.stock_minimo) ? 'bajo' : ''
                        }">
                            Stock: ${escapar(r.stock)} ${escapar(r.unidad)}
                        </span>

                        <strong>${moneda(r.precio)}</strong>

                    </div>

                    <small>Ubicación: ${escapar(r.ubicacion || 'Sin asignar')}</small>

                </button>`;
        }).join('') : vacio(
            'orden-repuestos-vacio',
            'No hay repuestos disponibles para esta búsqueda.'
        ));
    }

    const cantidadRepuesto = () => Number($('ordenRepuestoCantidad').value);

    const cantidadValida = (r, cantidad) => Boolean(
        r && Number.isInteger(cantidad) &&
        cantidad > 0 && cantidad <= Number(r.stock)
    );

    function actualizarSubtotalRepuesto() {
        const r = repuestos.seleccionado;
        const cantidad = cantidadRepuesto();
        const valida = cantidadValida(r, cantidad);

        $('guardarRepuestoOrden').disabled =
            estado.ocupado || !editable(actual()) || !valida;

        texto('ordenRepuestoSubtotal',
            valida ? moneda(cantidad * Number(r.precio)) : '—');

        texto('ordenRepuestoStockRestante',
            valida ? Number(r.stock) - cantidad : '—');
    }

    function seleccionarRepuesto(id) {
        const r = repuestos.disponibles.find(r => mismaId(r.id, id));
        if (!r) return;

        repuestos.seleccionado = r;

        $('ordenRepuestoForm').elements.producto_id.value = r.id;

        texto('ordenRepuestoNombre', r.nombre);
        texto('ordenRepuestoStock', `${r.stock} ${r.unidad}`);
        texto('ordenRepuestoPrecio', moneda(r.precio));
        texto('ordenRepuestoUbicacion', r.ubicacion || 'Sin asignar');

        $('ordenRepuestoCantidad').max = r.stock;
        $('ordenRepuestoCantidad').value = 1;
        $('ordenRepuestoSeleccionado').hidden = false;

        mensaje('ordenRepuestoMensaje');

        renderizarDisponibles();
        actualizarSubtotalRepuesto();
    }

    function limpiarSelectorRepuestos() {
        repuestos.disponibles = [];
        repuestos.seleccionado = null;

        $('ordenRepuestoForm').reset();
        $('buscarRepuestoOrden').value = '';

        $('ordenRepuestoForm').elements.producto_id.value = '';
        $('ordenRepuestoCantidad').removeAttribute('max');
        $('ordenRepuestoSeleccionado').hidden = true;

        html('ordenRepuestosDisponibles');
        mensaje('ordenRepuestoMensaje');

        actualizarSubtotalRepuesto();
    }

    on('agregarRepuestoOrden', 'click', () => {
        if (!disponible() || !editable(actual())) return;

        ejecutar('ordenRepuestosMensaje', async () => {
            limpiarSelectorRepuestos();

            repuestos.disponibles = await consultar(
                `/${actual().id}/repuestos/disponibles`
            );

            renderizarDisponibles();
            abrir('ordenRepuestoModal');
        });
    });

    on('buscarRepuestoOrden', 'input', () => {
        if (!estado.ocupado) renderizarDisponibles();
    });

    on('ordenRepuestosDisponibles', 'click', e => {
        if (estado.ocupado) return;

        const boton = e.target.closest('[data-repuesto]');

        if (boton)
            seleccionarRepuesto(boton.dataset.repuesto);
    });

    on('ordenRepuestoCantidad', 'input', actualizarSubtotalRepuesto);
    on('ordenRepuestoModal', 'close', limpiarSelectorRepuestos);

    on('ordenRepuestoForm', 'submit', e => {
        e.preventDefault();

        if (!disponible() || !editable(actual())) return;

        const r = repuestos.seleccionado;
        const cantidad = cantidadRepuesto();

        if (!cantidadValida(r, cantidad))
            return mensaje('ordenRepuestoMensaje',
                'Ingresá una cantidad válida.', true);

        const id = actual().id;

        if (!confirm(
            `¿Agregar ${cantidad} de ${r.nombre}? Se descontarán del inventario.`
        )) return;

        ejecutar('ordenRepuestoMensaje', async () => {

            await consultar(`/${id}/repuestos`, 'POST', {
                producto_id: r.id,
                cantidad
            });

            cerrar('ordenRepuestoModal');
            await refrescarGuardado(id);
        });
    });

    // DEVOLUCIÓN AL INVENTARIO (SIN REEMBOLSO MONETARIO)

    function limpiarDevolucion() {
        $('ordenDevolucionForm').reset();
        html('ordenDevolucionDatos');
        mensaje('ordenDevolucionMensaje');
    }

    on('ordenRepuestosListado', 'click', e => {
        if (!disponible() || !permiteDevolucion(actual())) return;

        const boton = e.target.closest('[data-devolver-repuesto]');

        const r = boton && repuestos.registrados.find(r =>
            mismaId(r.id, boton.dataset.devolverRepuesto)
        );

        if (!r) return;

        limpiarDevolucion();

        $('ordenDevolucionForm').elements.repuesto_id.value = r.id;

        html('ordenDevolucionDatos', `
            <strong>${escapar(r.nombre)}</strong>
            <small>${escapar(r.codigo)} · ${escapar(r.marca)}</small>

            ${fila('Cantidad a devolver', `${r.cantidad} ${r.unidad}`)}
            ${fila('Importe retirado de la orden', moneda(r.subtotal))}
        `);

        abrir('ordenDevolucionModal');
    });

    on('ordenDevolucionForm', 'submit', e => {
        e.preventDefault();

        if (!disponible() || !permiteDevolucion(actual())) return;

        const { repuesto_id, motivo } = formulario(e.currentTarget);
        const observacion = motivo.trim();
        const id = actual().id;

        if (!observacion || observacion.length > 250)
            return mensaje('ordenDevolucionMensaje',
                'Ingresá un motivo de devolución válido.', true);

        if (!repuestos.registrados.some(r => mismaId(r.id, repuesto_id)))
            return mensaje('ordenDevolucionMensaje',
                'El repuesto ya no está registrado. Volvé a abrir la orden.', true);

        ejecutar('ordenDevolucionMensaje', async () => {

            await consultar(
                `/${id}/repuestos/${repuesto_id}/devolver`,
                'POST',
                { motivo: observacion }
            );

            cerrar('ordenDevolucionModal');
            await refrescarGuardado(id);
        });
    });

    on('ordenDevolucionModal', 'close', limpiarDevolucion);

    // EVENTOS GENERALES

    on('nuevaOrden', 'click', () =>
        ejecutar('ordenesMensaje', () => abrirFormulario())
    );

    on('editarOrden', 'click', () => {
        if (disponible() && editable(actual()))
            ejecutar('ordenDetalleMensaje', () => abrirFormulario(actual()));
    });

    on('ordenesListado', 'click', e => {
        const boton = e.target.closest('[data-orden]');

        if (boton && !estado.ocupado)
            ejecutar('ordenesMensaje', () => abrirDetalle(boton.dataset.orden));
    });

    on('ordenesPaginacion', 'click', e => {
        const boton = e.target.closest('[data-pagina]');

        if (!boton || boton.disabled || estado.ocupado) return;

        estado.pagina = Number(boton.dataset.pagina);
        renderizar();
    });

    ['buscarOrden', 'filtroEstado', 'filtroTipo'].forEach(id =>
        on(id, id === 'buscarOrden' ? 'input' : 'change', () => {
            estado.pagina = 1;
            renderizar();
        })
    );

    document.querySelectorAll('[data-cerrar]').forEach(boton =>
        boton.addEventListener('click', () => {
            if (!estado.ocupado)
                cerrar(boton.dataset.cerrar);
        })
    );

    document.querySelectorAll('.cliente-modal').forEach(modal =>
        modal.addEventListener('cancel', e => {
            if (estado.ocupado) e.preventDefault();
        })
    );

    actualizarAcciones();
    ejecutar('ordenesMensaje', cargarOrdenes);
});