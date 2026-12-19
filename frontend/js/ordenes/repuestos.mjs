export function prepararRepuestos({ $, on, html, texto, estado, escapar, normalizar, fecha, moneda, mismaId, vacio, consultar, esActual, mensaje, disponible, permiteDevolucion, editable, actual, abrir, ejecutar, cerrar, renderizarCostos, actualizarAcciones, refrescarGuardado, fila, formulario }) {
    const repuestos = {
        disponibles: [], seleccionado: null, registrados: []
    };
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

    return { cargarRepuestos, actualizarSubtotalRepuesto };
}
