import { $, API, estadosBase, normalizar, escapar, numeroSolicitud, claseEstado, texto,
    mensaje, formatearFecha, renderizarColeccion } from './comun.mjs';
import { consultar } from './api.mjs';

const fase = p => p.estado_codigo === 'pendiente' && p.visto_en ? 'en_revision'
    : p.estado_codigo === 'respondido' && p.decision ? p.decision : p.estado_codigo;
const labels = { pendiente:'Sin revisión', en_revision:'Revisado', aceptado:'Aceptado', rechazado:'Rechazado' };

export function listado({ abrirDetalle }) {
    const estado = { presupuestos: [], pagina: 1, porPagina: 15 };
    const filtros = ['buscarPresupuesto', 'filtroCliente', 'filtroEstado'].map($);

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
        const opciones = [...estados, {codigo:'aceptado'}, {codigo:'rechazado'}];
        opciones.forEach(e => select.add(new Option(labels[e.codigo] || e.nombre, e.codigo)));

        select.value = opciones.some(e => e.codigo === seleccionado)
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
            (!estadoFiltro || fase(p) === estadoFiltro)
        );
    }

    // TABLA DE PRESUPUESTOS

    function crearFila(p) {
        const fila = document.createElement('tr');
        const registrado = p.tipo_cliente === 'registrado';
        const nombre = registrado ? p.usuario || p.cliente : p.cliente;
        const habilitado = ['pendiente','en_revision'].includes(p.estado_codigo);
        const textoEstado = labels[fase(p)] || p.estado;

        fila.setAttribute('role', 'row');
        fila.innerHTML = `
            <td role="cell" class="presupuesto-numero">${escapar(numeroSolicitud(p.id))}</td>
            <td role="cell"><span class="presupuesto-campo-movil" aria-hidden="true">Cliente</span>
                <div class="presupuesto-cliente">
                    <strong>${escapar(nombre)}</strong>
                    <small>${escapar(p.email)}</small>
                </div>
            </td>
            <td role="cell"><span class="presupuesto-campo-movil" aria-hidden="true">Tipo</span>
                <span class="presupuesto-tipo ${registrado ? 'registrado' : 'invitado'}">
                    ${registrado ? 'Registrado' : p.tipo_cliente === 'taller' ? 'Cliente del taller' : 'Invitado'}
                </span>
            </td>
            <td role="cell"><span class="presupuesto-campo-movil" aria-hidden="true">Fecha</span>${escapar(formatearFecha(p.creado_en))}</td>
            <td role="cell"><span class="presupuesto-campo-movil" aria-hidden="true">Estado</span>
                <span class="presupuesto-estado ${claseEstado(p.estado_codigo)}">
                    ${escapar(textoEstado)}
                </span>
            </td>
            <td role="cell"><span class="presupuesto-campo-movil" aria-hidden="true">Acciones</span>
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
        if (!boton || boton.disabled) return;

        const id = Number(boton.dataset.id);
        if (!Number.isSafeInteger(id) || id <= 0) return;

        abrirDetalle(id, boton.dataset.accion === 'responder');
    });

    return { cargarPresupuestos };
}
