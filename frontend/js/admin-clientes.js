document.addEventListener('DOMContentLoaded', () => {

    const $ = id => document.getElementById(id);
    const csrf = document.querySelector('meta[name="csrf-token"]').content;
    const API = '/admin/api';

    const estado = {
        clientes: [],
        modelos: [],
        detalle: null,
        pagina: 1,
        porPagina: 12,
        guardando: false
    };

    const tipos = {
        auto: 'Automóvil',
        moto: 'Motocicleta',
        camioneta: 'Camioneta',
        camion: 'Camión',
        utilitario: 'Utilitario',
        tractor: 'Tractor',
        excavadora: 'Excavadora',
        grua: 'Grúa',
        maquinaria: 'Maquinaria pesada',
        otro: 'Otro'
    };

    const normalizar = valor => String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().trim();

    const escapar = valor => String(valor ?? '').replace(
        /[&<>"']/g,
        c => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]
    );

    const tipoCliente = cliente =>
        cliente.tipo === 'empresa' ? 'Empresa' : 'Particular';

    const etiquetaEstado = activo => `
        <span class="cliente-estado ${activo ? 'activo' : 'inactivo'}">
            ${activo ? '● Activo' : '● Inactivo'}
        </span>
    `;

    function mensaje(id, texto = '', error = false) {
        $(id).textContent = texto;
        $(id).classList.toggle('error', error);
    }

    async function consultar(ruta, metodo = 'GET', datos = null) {
        const opciones = {
            method: metodo,
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json' }
        };

        if (metodo !== 'GET') {
            opciones.headers['Content-Type'] = 'application/json';
            opciones.body = JSON.stringify({
                ...datos,
                _csrf: csrf
            });
        }

        const respuesta = await fetch(`${API}${ruta}`, opciones);

        if (respuesta.redirected || respuesta.status === 401) {
            location.href = '/login';
            throw new Error('La sesión ha finalizado.');
        }

        if (respuesta.status === 403)
            throw new Error('Operación no autorizada.');

        const resultado = await respuesta.json().catch(() => null);

        if (!respuesta.ok || !resultado?.ok)
            throw new Error(
                resultado?.mensaje || 'No se pudo completar la operación.'
            );

        return resultado.datos;
    }

    function datosFormulario(formulario) {
        return Object.fromEntries(new FormData(formulario));
    }

    function completarFormulario(formulario, datos = {}) {
        formulario.reset();

        Object.entries(datos).forEach(([campo, valor]) => {
            const elemento = formulario.elements.namedItem(campo);

            if (elemento)
                elemento.value = valor ?? '';
        });
    }

    function abrir(id) {
        if (!$(id).open)
            $(id).showModal();
    }

    function cerrar(id) {
        if ($(id).open)
            $(id).close();
    }

    async function ejecutar(idMensaje, operacion) {
        if (estado.guardando) return;

        estado.guardando = true;
        mensaje(idMensaje);

        const botones = [...document.querySelectorAll(
            '.cliente-modal button'
        )].filter(boton => !boton.disabled);

        botones.forEach(boton => boton.disabled = true);

        try {
            await operacion();
        } catch (error) {
            mensaje(idMensaje, error.message, true);
        } finally {
            botones.forEach(boton => boton.disabled = false);
            estado.guardando = false;

            if (estado.detalle)
                $('nuevoVehiculo').disabled =
                    !estado.detalle.cliente.activo;
        }
    }


    // ESTADISTICAS Y LISTADO

    function actualizarEstadisticas(datos) {
        $('statTotal').textContent = datos.total;
        $('statActivos').textContent = datos.activos;
        $('statParticulares').textContent = datos.particulares;
        $('statEmpresas').textContent = datos.empresas;
    }

    function filtrarClientes() {
        const busqueda = normalizar($('buscarCliente').value);
        const tipo = $('filtroTipo').value;
        const activo = $('filtroEstado').value;

        return estado.clientes.filter(cliente => {
            const texto = normalizar([
                cliente.nombre,
                cliente.documento,
                cliente.telefono,
                cliente.email
            ].join(' '));

            return texto.includes(busqueda) &&
                (!tipo || cliente.tipo === tipo) &&
                (!activo || String(cliente.activo) === activo);
        });
    }

    function tarjetaCliente(cliente) {
        return `
            <article class="cliente-tarjeta">

                <div class="cliente-tarjeta-header">

                    <span class="cliente-icono">
                        ${cliente.tipo === 'empresa' ? '🏢' : '👤'}
                    </span>

                    <div>
                        <h3>${escapar(cliente.nombre)}</h3>
                        <p>${tipoCliente(cliente)}</p>
                    </div>

                </div>

                <p>Documento: ${escapar(cliente.documento || '—')}</p>
                <p>Teléfono: ${escapar(cliente.telefono || '—')}</p>
                <p>Correo: ${escapar(cliente.email || '—')}</p>

                <p>🚘 ${cliente.total_vehiculos} unidades activas</p>

                <div class="cliente-tarjeta-footer">

                    ${etiquetaEstado(cliente.activo)}

                    <button type="button"
                            class="cliente-btn"
                            data-cliente="${cliente.id}">
                        Ver detalle
                    </button>

                </div>

            </article>
        `;
    }

    function renderizarClientes() {
        const clientes = filtrarClientes();

        const paginas = Math.max(
            1, Math.ceil(clientes.length / estado.porPagina)
        );

        estado.pagina = Math.min(
            Math.max(estado.pagina, 1), paginas
        );

        const inicio = (estado.pagina - 1) * estado.porPagina;
        const visibles = clientes.slice(
            inicio, inicio + estado.porPagina
        );

        $('clientesListado').innerHTML = visibles.length
            ? visibles.map(tarjetaCliente).join('')
            : `
                <div class="panel-vacio">
                    <span class="panel-vacio-icono">👥</span>
                    <h3>No se encontraron clientes</h3>
                    <p>Registrá un cliente o modificá los filtros.</p>
                </div>
            `;

        $('clientesPaginacion').innerHTML = clientes.length
            ? `
                <button class="cliente-btn"
                        data-pagina="${estado.pagina - 1}"
                        ${estado.pagina === 1 ? 'disabled' : ''}>
                    Anterior
                </button>

                <span>
                    Página ${estado.pagina} de ${paginas}
                    · ${clientes.length} clientes
                </span>

                <button class="cliente-btn"
                        data-pagina="${estado.pagina + 1}"
                        ${estado.pagina === paginas ? 'disabled' : ''}>
                    Siguiente
                </button>
            `
            : '';
    }

    async function cargarClientes() {
        const datos = await consultar('/clientes');

        estado.clientes = datos.clientes;

        actualizarEstadisticas(datos.estadisticas);
        renderizarClientes();
    }


    // REGISTRO Y EDICION DE CLIENTES

    function formularioCliente(cliente = null) {
        completarFormulario($('clienteForm'), cliente || {});

        $('clienteModalTitulo').textContent = cliente
            ? 'Editar cliente'
            : 'Registrar cliente';

        mensaje('clienteFormMensaje');
        abrir('clienteModal');
    }

    $('clienteForm').addEventListener('submit', evento => {
        evento.preventDefault();

        ejecutar('clienteFormMensaje', async () => {
            const { id, ...datos } = datosFormulario(evento.target);

            const cliente = await consultar(
                id ? `/clientes/${id}` : '/clientes',
                id ? 'PUT' : 'POST',
                datos
            );

            cerrar('clienteModal');

            mensaje(
                'clientesMensaje',
                id ? 'Cliente actualizado.' : 'Cliente registrado.'
            );

            try {
                await cargarClientes();
                await abrirDetalle(cliente.id);
            } catch {
                mensaje(
                    'clientesMensaje',
                    'Cliente guardado. Actualizá la página para ver los cambios.',
                    true
                );
            }
        });
    });


    // DETALLE DEL CLIENTE

    const campoDetalle = (nombre, valor) => `
        <div class="cliente-dato">
            <small>${nombre}</small>
            <strong>${escapar(valor ?? '—')}</strong>
        </div>
    `;

    function tarjetaVehiculo(vehiculo) {
        return `
            <article class="cliente-unidad">

                <div class="clientes-encabezado">

                    <strong>
                        ${escapar(vehiculo.marca)}
                        ${escapar(vehiculo.modelo)}
                    </strong>

                    ${etiquetaEstado(vehiculo.activo)}

                </div>

                <div class="cliente-detalle-grid">

                    ${campoDetalle(
                        'Tipo', tipos[vehiculo.tipo] || vehiculo.tipo
                    )}

                    ${campoDetalle('Año', vehiculo.anio)}
                    ${campoDetalle('Patente', vehiculo.patente)}
                    ${campoDetalle('Número de serie', vehiculo.numero_serie)}
                    ${campoDetalle('Color', vehiculo.color)}
                    ${campoDetalle('Kilometraje', vehiculo.kilometraje)}
                    ${campoDetalle('Observaciones', vehiculo.observaciones)}

                </div>

                <div class="cliente-unidad-acciones">

                    <button type="button"
                            class="cliente-btn"
                            data-editar-vehiculo="${vehiculo.id}">
                        Editar unidad
                    </button>

                    <button type="button"
                            class="cliente-btn ${vehiculo.activo ? 'peligro' : ''}"
                            data-estado-vehiculo="${vehiculo.id}">
                        ${vehiculo.activo ? 'Desactivar' : 'Activar'}
                    </button>

                </div>

            </article>
        `;
    }

    function renderizarDetalle() {
        const { cliente, vehiculos } = estado.detalle;

        $('clienteDetalleDatos').innerHTML = `
            <div class="clientes-encabezado">

                <h2>${escapar(cliente.nombre)}</h2>
                ${etiquetaEstado(cliente.activo)}

            </div>

            <div class="cliente-detalle-grid">

                ${campoDetalle('Tipo', tipoCliente(cliente))}
                ${campoDetalle('Documento', cliente.documento)}
                ${campoDetalle('Teléfono', cliente.telefono)}
                ${campoDetalle('Correo', cliente.email)}
                ${campoDetalle('Dirección', cliente.direccion)}
                ${campoDetalle('Observaciones', cliente.observaciones)}

            </div>
        `;

        $('clienteVehiculos').innerHTML = vehiculos.length
            ? vehiculos.map(tarjetaVehiculo).join('')
            : `
                <div class="panel-vacio">
                    <p>Este cliente todavía no tiene vehículos registrados.</p>
                </div>
            `;

        $('nuevoVehiculo').disabled = !cliente.activo;

        $('estadoCliente').textContent = cliente.activo
            ? 'Desactivar cliente'
            : 'Activar cliente';

        $('estadoCliente').classList.toggle(
            'peligro', cliente.activo
        );
    }

    let consultaDetalle = 0;

    async function abrirDetalle(id) {
        const consulta = ++consultaDetalle;
        const detalle = await consultar(`/clientes/${id}`);

        if (consulta !== consultaDetalle) return;

        estado.detalle = detalle;

        mensaje('clienteDetalleMensaje');
        renderizarDetalle();
        abrir('clienteDetalleModal');
    }

    $('editarCliente').addEventListener('click', () => {
        if (estado.detalle && !estado.guardando)
            formularioCliente(estado.detalle.cliente);
    });

    $('estadoCliente').addEventListener('click', () => {
        if (!estado.detalle || estado.guardando) return;

        const cliente = estado.detalle.cliente;
        const activo = !cliente.activo;

        if (!confirm(
            `¿Deseás ${activo ? 'activar' : 'desactivar'} este cliente?`
        )) return;

        ejecutar('clienteDetalleMensaje', async () => {
            await consultar(
                `/clientes/${cliente.id}/estado`,
                'PATCH',
                { activo }
            );

            try {
                await abrirDetalle(cliente.id);
                await cargarClientes();
                mensaje('clienteDetalleMensaje', 'Estado actualizado.');
            } catch {
                mensaje(
                    'clienteDetalleMensaje',
                    'Estado guardado. Actualizá la página.',
                    true
                );
            }
        });
    });


    // CATALOGO DE MARCAS Y MODELOS

    async function cargarModelos(seleccionado = '') {
        estado.modelos = await consultar('/modelos-vehiculos');

        const select = $('vehiculoForm').elements.vehiculo_id;

        select.innerHTML = `
            <option value="">Seleccionar modelo</option>
            ${estado.modelos.map(modelo => `
                <option value="${modelo.id}">
                    ${escapar(modelo.marca)}
                    ${escapar(modelo.modelo)}
                    — ${escapar(tipos[modelo.tipo] || modelo.tipo || 'Sin tipo')}
                </option>
            `).join('')}
        `;

        select.value = String(seleccionado);
    }

    $('nuevoModelo').addEventListener('click', () => {
        $('modeloForm').reset();
        mensaje('modeloFormMensaje');
        abrir('modeloModal');
    });

    $('modeloForm').addEventListener('submit', evento => {
        evento.preventDefault();

        ejecutar('modeloFormMensaje', async () => {
            const modelo = await consultar(
                '/modelos-vehiculos',
                'POST',
                datosFormulario(evento.target)
            );

            cerrar('modeloModal');

            try {
                await cargarModelos(modelo.id);

                mensaje(
                    'vehiculoFormMensaje',
                    'Marca y modelo registrados.'
                );
            } catch {
                mensaje(
                    'vehiculoFormMensaje',
                    'Modelo guardado. Volvé a abrir el formulario.',
                    true
                );
            }
        });
    });


    // REGISTRO Y EDICION DE VEHICULOS

    async function formularioVehiculo(vehiculo = null) {
        if (!estado.detalle || estado.guardando) return;

        const cliente = estado.detalle.cliente;

        try {
            await cargarModelos(vehiculo?.vehiculo_id || '');

            completarFormulario($('vehiculoForm'), {
                ...(vehiculo || {}),
                cliente_id: cliente.id
            });

            $('vehiculoForm').elements.anio.max =
                new Date().getFullYear() + 1;

            $('vehiculoModalTitulo').textContent = vehiculo
                ? 'Editar unidad'
                : 'Registrar unidad';

            mensaje('vehiculoFormMensaje');
            abrir('vehiculoModal');

        } catch (error) {
            mensaje('clienteDetalleMensaje', error.message, true);
        }
    }

    $('vehiculoForm').addEventListener('submit', evento => {
        evento.preventDefault();

        ejecutar('vehiculoFormMensaje', async () => {
            const {
                id, cliente_id, ...datos
            } = datosFormulario(evento.target);

            if (!datos.patente.trim() && !datos.numero_serie.trim())
                throw new Error(
                    'Ingresá una patente o un número de serie.'
                );

            const unidad = await consultar(
                id
                    ? `/vehiculos-clientes/${id}`
                    : `/clientes/${cliente_id}/vehiculos`,
                id ? 'PUT' : 'POST',
                datos
            );

            cerrar('vehiculoModal');
            if (!id && origen.get('volver')==='orden') document.querySelectorAll('[data-volver-orden]').forEach(a=>{
                a.href='/admin/ordenes?volver=cliente&unidad='+encodeURIComponent(unidad.id);
            });

            try {
                await abrirDetalle(cliente_id);
                await cargarClientes();

                mensaje(
                    'clienteDetalleMensaje',
                    id ? 'Unidad actualizada.' : 'Unidad registrada.'
                );
            } catch {
                mensaje(
                    'clienteDetalleMensaje',
                    'Unidad guardada. Actualizá la página.',
                    true
                );
            }
        });
    });

    $('clienteVehiculos').addEventListener('click', evento => {
        if (!estado.detalle || estado.guardando) return;

        const editar = evento.target.closest('[data-editar-vehiculo]');
        const cambiar = evento.target.closest('[data-estado-vehiculo]');

        if (!editar && !cambiar) return;

        const id = Number(
            editar?.dataset.editarVehiculo ||
            cambiar?.dataset.estadoVehiculo
        );

        const vehiculo = estado.detalle.vehiculos.find(v => v.id === id);

        if (!vehiculo) return;

        if (editar) {
            formularioVehiculo(vehiculo);
            return;
        }

        const activo = !vehiculo.activo;

        if (!confirm(
            `¿Deseás ${activo ? 'activar' : 'desactivar'} esta unidad?`
        )) return;

        ejecutar('clienteDetalleMensaje', async () => {
            await consultar(
                `/vehiculos-clientes/${id}/estado`,
                'PATCH',
                { activo }
            );

            try {
                await abrirDetalle(vehiculo.cliente_id);
                await cargarClientes();
                mensaje('clienteDetalleMensaje', 'Estado actualizado.');
            } catch {
                mensaje(
                    'clienteDetalleMensaje',
                    'Estado guardado. Actualizá la página.',
                    true
                );
            }
        });
    });


    // EVENTOS GENERALES

    $('nuevoCliente').addEventListener('click', () => {
        if (!estado.guardando) formularioCliente();
    });

    $('nuevoVehiculo').addEventListener('click', () => {
        formularioVehiculo();
    });

    $('clientesListado').addEventListener('click', evento => {
        const boton = evento.target.closest('[data-cliente]');

        if (!boton || estado.guardando) return;

        abrirDetalle(boton.dataset.cliente).catch(error => {
            mensaje('clientesMensaje', error.message, true);
        });
    });

    $('clientesPaginacion').addEventListener('click', evento => {
        const boton = evento.target.closest('[data-pagina]');

        if (!boton || boton.disabled) return;

        estado.pagina = Number(boton.dataset.pagina);
        renderizarClientes();
    });

    ['buscarCliente', 'filtroTipo', 'filtroEstado'].forEach(id => {
        $(id).addEventListener(
            id === 'buscarCliente' ? 'input' : 'change',
            () => {
                estado.pagina = 1;
                renderizarClientes();
            }
        );
    });

    document.querySelectorAll('[data-cerrar]').forEach(boton => {
        boton.addEventListener('click', () => {
            if (!estado.guardando)
                cerrar(boton.dataset.cerrar);
        });
    });

    document.querySelectorAll('.cliente-modal').forEach(modal => {
        modal.addEventListener('cancel', evento => {
            if (estado.guardando)
                evento.preventDefault();
        });
    });

    const origen=new URLSearchParams(location.search);
    if (origen.get('volver')==='orden') document.querySelectorAll('[data-volver-orden]').forEach(a=>a.hidden=false);
    if (origen.get('registrar')==='1') formularioCliente();

    cargarClientes().catch(error => {
        mensaje('clientesMensaje', error.message, true);
        $('clientesListado').replaceChildren();
    });

});