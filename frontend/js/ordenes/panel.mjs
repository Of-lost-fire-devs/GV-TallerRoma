import { prepararFotos } from './fotos.mjs';
import { prepararRepuestos } from './repuestos.mjs';
import { prepararEstimacion } from './estimacion.mjs';
import { prepararSelectorUnidad } from './selector-unidad.mjs';

document.addEventListener('DOMContentLoaded', () => {
    const $ = id => document.getElementById(id);
    const on = (id, evento, fn) => $(id).addEventListener(evento, fn);
    const html = (id, contenido = '') => $(id).innerHTML = contenido;
    const texto = (id, valor) => $(id).textContent = valor;
    const csrf = document.querySelector('meta[name="csrf-token"]').content;
    const API = '/admin/api/ordenes';
    const filtrosUrl = new URLSearchParams(location.search);
    const fechaForm = $('filtroFechaOrden');
    $('filtroEstado').value = filtrosUrl.get('estado') || '';

    const estado = {
        ordenes: [], detalle: null, pagina: 1,
        porPagina: 12, ocupado: false
    };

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

    function etiqueta(orden) {
        const etapa = orden.etapa || orden.estado;
        const titulo = etapa === 'en_taller' ? 'Vehículo en taller' : estados[etapa];
        const detalle = etapa !== orden.estado &&
            ['diagnostico', 'esperando_repuestos'].includes(orden.estado)
            ? estados[orden.estado] : '';
        return `<div class="orden-etapa">
            <span class="orden-estado ${escapar(etapa)}">${escapar(titulo || etapa)}</span>
            ${detalle ? `<small>${escapar(detalle)}</small>` : ''}
        </div>`;
    }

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
        const recibir = $('recibirOrden');
        recibir.hidden = !orden || Boolean(orden.recibido_en) || ['entregado','cancelado'].includes(orden.estado);
        recibir.disabled = ocupado || recibir.hidden;
        $('cambiarEstadoOrden').disabled = ocupado || !transiciones[orden?.estado]?.length;
        $('agregarFotoOrden').disabled = ocupado || !permiteFoto(orden);
        $('agregarRepuestoOrden').disabled = ocupado || !editable(orden);

        document.querySelectorAll('[data-devolver-repuesto]').forEach(b =>
            b.disabled = ocupado || !permiteDevolucion(orden)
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
                    ${etiqueta(o)}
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
        const filtroDetalle = ['diagnostico', 'esperando_repuestos'].includes(filtroEstado);

        const ordenes = estado.ordenes.filter(o =>
            normalizar([
                numero(o.id), o.id, o.cliente, o.marca, o.modelo,
                o.patente, o.numero_serie, o.tecnico, o.motivo
            ].join(' ')).includes(busqueda) &&
            (!filtroEstado || (filtroDetalle ? o.estado : o.etapa || o.estado) === filtroEstado) &&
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
        const fechas = new URLSearchParams();
        for (const [clave,valor] of new FormData(fechaForm)) if (valor) fechas.set(clave,valor);
        const datos = await consultar(fechas.size ? '?' + fechas : '');
        estado.ordenes = datos.ordenes;

        document.querySelectorAll('[data-stat]').forEach(el =>
            el.textContent = datos.estadisticas[el.dataset.stat] ?? 0
        );

        renderizar();
    }

    // REGISTRO Y EDICIÓN

    const estimacion = prepararEstimacion($('ordenForm'), consultar);
    on('ordenRegistrarCliente','click',e=>{ if (!estimacion.guardar()) e.preventDefault(); });
    const selectorUnidad = prepararSelectorUnidad($('ordenForm'), normalizar);
    on('ordenActualizarUnidades', 'click', () => ejecutar('ordenFormMensaje', async () => {
        const { vehiculos } = await consultar('/opciones');
        selectorUnidad.actualizar(vehiculos);
        mensaje('ordenFormMensaje', 'Unidades actualizadas.');
    }));

    async function abrirFormulario(orden = null, borrador = null, presupuesto = '') {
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

        selectorUnidad.iniciar(vehiculos, orden?.vehiculo_cliente_id);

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
        await estimacion.abrir(borrador,presupuesto);
        texto('progresoValor', `${form.elements.progreso.value}%`);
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

            estimacion.limpiar();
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
            ['Recepción del vehículo', o.recibido_en ? fecha(o.recibido_en) : 'No registrada'],
            ['Entrega estimada', fechaCorta(o.fecha_estimada)],
            ['Finalización', fecha(o.fecha_finalizacion)]
        ];

        html('ordenDetalleDatos', `
            <div class="clientes-encabezado">
                <h2>${escapar(o.marca)} ${escapar(o.modelo)}</h2>
                ${etiqueta(o)}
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

    const { cargarFotos } = prepararFotos({ $, on, html, texto, API, escapar, fecha, vacio, consultar, esActual, mensaje, disponible, permiteFoto, actual, abrir, ejecutar, cerrar });
    const { cargarRepuestos, actualizarSubtotalRepuesto } = prepararRepuestos({
        $, on, html, texto, estado, escapar, normalizar, fecha, moneda, mismaId, vacio, consultar, esActual, mensaje, disponible, permiteDevolucion, editable, actual, abrir, ejecutar, cerrar, renderizarCostos, actualizarAcciones, refrescarGuardado, fila, formulario
    });

    // RECEPCIÓN Y FILTROS

    on('recibirOrden','click',() => {
        if (!disponible() || $('recibirOrden').hidden || !confirm('¿El vehículo ya está físicamente en el taller?')) return;
        const id = actual().id;
        ejecutar('ordenDetalleMensaje',async () => {
            await consultar(`/${id}/recepcion`,'POST');
            await refrescarGuardado(id);
            mensaje('ordenDetalleMensaje','Recepción registrada.');
        });
    });
    function aplicarFechas() {
        estado.pagina = 1;
        ejecutar('ordenesMensaje',cargarOrdenes);
    }
    on('filtroFechaOrden','submit',e => { e.preventDefault(); aplicarFechas(); });
    on('filtroFechaOrden','reset',() => setTimeout(aplicarFechas,0));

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
    ejecutar('ordenesMensaje', async () => {
        await cargarOrdenes();
        if (['estimacion','cliente'].includes(filtrosUrl.get('volver'))) {
            const borrador=estimacion.recuperar();
            if (borrador) {
                const datos=borrador.id ? (await consultar('/'+encodeURIComponent(borrador.id))).orden : null;
                if (!datos || editable(datos)) {
                    const unidad=filtrosUrl.get('unidad');
                    if (!datos && /^[1-9]\d{0,9}$/.test(unidad || '')) {
                        borrador.vehiculo_cliente_id=unidad;
                        borrador.presupuesto_id='';
                    }
                    await abrirFormulario(datos,borrador,filtrosUrl.get('presupuesto'));
                }
            }
            history.replaceState(null,'',location.pathname);
            return;
        }
        const orden = filtrosUrl.get('orden');
        if (/^[1-9]\d{0,9}$/.test(orden || '')) await abrirDetalle(orden);
    });
});