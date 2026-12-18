'use strict';

const modalCompatibilidad = $('compatibilidadModal');
const formCompatibilidad = $('compatibilidadForm');

const modalVehiculo = $('vehiculoModal');
const formVehiculo = $('vehiculoForm');

const estadoCompatibilidad = {
    producto: null,
    vehiculos: [],
    registros: [],
    ocupado: false
};

let guardandoVehiculo = false;


/* =========================
   MENSAJES Y ESTADO
========================= */

const mensajeCompatibilidad = (mensaje, exito = false) => {
    const elemento = $('compatibilidadMensaje');

    elemento.textContent = mensaje;
    elemento.classList.toggle('exito', exito);
};

const bloquearCompatibilidad = ocupado => {
    estadoCompatibilidad.ocupado = ocupado;

    $('agregarCompatibilidad').disabled = ocupado;
    $('nuevoVehiculo').disabled = ocupado;

    $('tablaCompatibilidades')
        .querySelectorAll('button')
        .forEach(boton => boton.disabled = ocupado);
};


/* =========================
   MARCAS Y MODELOS
========================= */

const nombresTiposVehiculos = {
    auto: 'Auto',
    moto: 'Moto',
    camioneta: 'Camioneta',
    camion: 'Camión',
    utilitario: 'Utilitario',
    otro: 'Otro'
};

const cargarModelosVehiculos = (seleccionado = '') => {
    const marca = $('compatibilidadMarca').value;
    const select = $('compatibilidadModelo');

    select.replaceChildren(
        new Option('Seleccionar modelo...', '')
    );

    const modelos = estadoCompatibilidad.vehiculos
        .filter(vehiculo => vehiculo.marca === marca);

    modelos.forEach(vehiculo => {
        const tipo = nombresTiposVehiculos[vehiculo.tipo]
            || 'Sin clasificar';

        select.add(new Option(
            `${vehiculo.modelo} (${tipo})`,
            vehiculo.id
        ));
    });

    select.disabled = !marca || !modelos.length;
    select.value = String(seleccionado);
};

const cargarMarcasVehiculos = (marca = '', modelo = '') => {
    const select = $('compatibilidadMarca');

    const marcas = [...new Set(
        estadoCompatibilidad.vehiculos.map(v => v.marca)
    )].sort((a, b) => a.localeCompare(b, 'es'));

    select.replaceChildren(
        new Option('Seleccionar marca...', '')
    );

    marcas.forEach(nombre => {
        select.add(new Option(nombre, nombre));
    });

    select.value = marca;

    cargarModelosVehiculos(modelo);
};

$('compatibilidadMarca').addEventListener('change', () => {
    cargarModelosVehiculos();
});


/* =========================
   LISTADO
========================= */

const renderizarCompatibilidades = () => {
    const registros = estadoCompatibilidad.registros;

    $('tablaCompatibilidades').innerHTML = registros.map(
        (registro, indice) => `
            <tr>
                <td>${escapar(registro.marca)}</td>
                <td>${escapar(registro.modelo)}</td>

                <td>
                    ${escapar(registro.desde)} –
                    ${escapar(registro.hasta)}
                </td>

                <td>
                    <button type="button"
                        class="producto-accion eliminar"
                        data-compatibilidad="${indice}"
                        title="Quitar compatibilidad"
                        aria-label="Quitar compatibilidad">✕</button>
                </td>
            </tr>
        `
    ).join('');

    $('compatibilidadCantidad').textContent =
        `${registros.length} registros`;

    $('compatibilidadVacia').hidden = registros.length > 0;
};

const actualizarCompatibilidades = async () => {
    const datos = await consultar(
        `/admin/api/productos/${estadoCompatibilidad.producto.id}`
    );

    estadoCompatibilidad.registros = datos.compatibilidades;

    renderizarCompatibilidades();
};


/* =========================
   ABRIR Y CERRAR MODAL
========================= */

const abrirCompatibilidades = async producto => {
    if (modalCompatibilidad.open ||
        estadoCompatibilidad.ocupado) return;

    bloquearCompatibilidad(true);

    try {
        const [detalle, vehiculos] = await Promise.all([
            consultar(`/admin/api/productos/${producto.id}`),
            consultar('/admin/api/clasificaciones/vehiculos')
        ]);

        estadoCompatibilidad.producto = detalle.producto;
        estadoCompatibilidad.registros = detalle.compatibilidades;
        estadoCompatibilidad.vehiculos = vehiculos;

        formCompatibilidad.reset();

        $('compatibilidadHasta').min = 1900;

        $('compatibilidadProducto').textContent =
            `${detalle.producto.nombre} · ${detalle.producto.codigo}`;

        mensajeCompatibilidad('');

        cargarMarcasVehiculos();
        renderizarCompatibilidades();

        modalCompatibilidad.showModal();

    } catch (error) {
        mostrarMensaje(error.message, true);

    } finally {
        bloquearCompatibilidad(false);
    }
};

const cerrarCompatibilidades = () => {
    if (!estadoCompatibilidad.ocupado && !guardandoVehiculo)
        modalCompatibilidad.close();
};

$('cerrarCompatibilidad').addEventListener(
    'click', cerrarCompatibilidades
);

$('finalizarCompatibilidad').addEventListener(
    'click', cerrarCompatibilidades
);

modalCompatibilidad.addEventListener('cancel', evento => {
    if (estadoCompatibilidad.ocupado || guardandoVehiculo)
        evento.preventDefault();
});


/* =========================
   VALIDACIÓN DE AÑOS
========================= */

$('compatibilidadDesde').addEventListener('input', () => {
    const desde = Number($('compatibilidadDesde').value);

    $('compatibilidadHasta').min =
        desde >= 1900 && desde <= 2100 ? desde : 1900;
});


/* =========================
   AGREGAR COMPATIBILIDAD
========================= */

formCompatibilidad.addEventListener('submit', async evento => {
    evento.preventDefault();

    if (estadoCompatibilidad.ocupado) return;

    const datos = Object.fromEntries(
        new FormData(formCompatibilidad)
    );

    const desde = Number(datos.desde);
    const hasta = Number(datos.hasta);

    if (!datos.vehiculo_id) {
        mensajeCompatibilidad('Seleccioná un vehículo.');
        return;
    }

    if (!Number.isInteger(desde) ||
        !Number.isInteger(hasta) ||
        desde < 1900 || hasta > 2100 || hasta < desde) {

        mensajeCompatibilidad('El rango de años no es válido.');
        return;
    }

    const duplicado = estadoCompatibilidad.registros.some(
        registro =>
            Number(registro.vehiculo_id) === Number(datos.vehiculo_id) &&
            Number(registro.desde) === desde &&
            Number(registro.hasta) === hasta
    );

    if (duplicado) {
        mensajeCompatibilidad('Esta compatibilidad ya existe.');
        return;
    }

    bloquearCompatibilidad(true);

    mensajeCompatibilidad('');

    try {
        await enviar(
            `/admin/api/productos/${estadoCompatibilidad.producto.id}/compatibilidades`,
            'POST',
            datos
        );

        await actualizarCompatibilidades();

        mensajeCompatibilidad(
            'Compatibilidad registrada correctamente.', true
        );

    } catch (error) {
        mensajeCompatibilidad(error.message);

    } finally {
        bloquearCompatibilidad(false);
    }
});


/* =========================
   QUITAR COMPATIBILIDAD
========================= */

$('tablaCompatibilidades').addEventListener('click', async evento => {
    const boton = evento.target.closest('[data-compatibilidad]');

    if (!boton || estadoCompatibilidad.ocupado) return;

    const registro = estadoCompatibilidad.registros[
        Number(boton.dataset.compatibilidad)
    ];

    if (!registro) return;

    const confirmar = window.confirm(
        `¿Quitar la compatibilidad con ${registro.marca} ` +
        `${registro.modelo} (${registro.desde}–${registro.hasta})?`
    );

    if (!confirmar) return;

    bloquearCompatibilidad(true);

    try {
        await enviar(
            `/admin/api/productos/${estadoCompatibilidad.producto.id}/compatibilidades`,
            'DELETE',
            {
                vehiculo_id: registro.vehiculo_id,
                desde: registro.desde,
                hasta: registro.hasta
            }
        );

        await actualizarCompatibilidades();

        mensajeCompatibilidad(
            'Compatibilidad eliminada correctamente.', true
        );

    } catch (error) {
        mensajeCompatibilidad(error.message);

    } finally {
        bloquearCompatibilidad(false);
    }
});


/* =========================
   REGISTRAR VEHÍCULO
========================= */

$('nuevoVehiculo').addEventListener('click', () => {
    if (estadoCompatibilidad.ocupado || modalVehiculo.open) return;

    formVehiculo.reset();
    $('vehiculoMensaje').textContent = '';

    modalVehiculo.showModal();
});

$('cerrarVehiculo').addEventListener('click', () => {
    if (!guardandoVehiculo)
        modalVehiculo.close();
});

modalVehiculo.addEventListener('cancel', evento => {
    if (guardandoVehiculo)
        evento.preventDefault();
});

formVehiculo.addEventListener('submit', async evento => {
    evento.preventDefault();

    if (guardandoVehiculo) return;

    const datos = Object.fromEntries(
        new FormData(formVehiculo)
    );

    datos.tipo = String(datos.tipo || '').trim();
    datos.marca = datos.marca.trim();
    datos.modelo = datos.modelo.trim();

    if (!datos.tipo || !datos.marca || !datos.modelo) {
        $('vehiculoMensaje').textContent =
            'Completá el tipo, la marca y el modelo.';
        return;
    }

    if (!Object.hasOwn(nombresTiposVehiculos, datos.tipo)) {
        $('vehiculoMensaje').textContent =
            'Seleccioná un tipo de vehículo válido.';
        return;
    }

    const marcaExistente = estadoCompatibilidad.vehiculos.find(
        v => normalizar(v.marca) === normalizar(datos.marca)
    );

    if (marcaExistente)
        datos.marca = marcaExistente.marca;

    const duplicado = estadoCompatibilidad.vehiculos.some(
        v => normalizar(v.marca) === normalizar(datos.marca) &&
             normalizar(v.modelo) === normalizar(datos.modelo)
    );

    if (duplicado) {
        $('vehiculoMensaje').textContent =
            'Este vehículo ya está registrado.';
        return;
    }

    guardandoVehiculo = true;
    $('guardarVehiculo').disabled = true;
    $('vehiculoMensaje').textContent = '';

    try {
        const vehiculo = await enviar(
            '/admin/api/clasificaciones/vehiculos',
            'POST',
            datos
        );

        estadoCompatibilidad.vehiculos.push(vehiculo);

        cargarMarcasVehiculos(
            vehiculo.marca,
            vehiculo.id
        );

        modalVehiculo.close();

        mensajeCompatibilidad(
            'Vehículo registrado. Indicá los años compatibles.', true
        );

    } catch (error) {
        $('vehiculoMensaje').textContent = error.message;

    } finally {
        guardandoVehiculo = false;
        $('guardarVehiculo').disabled = false;
    }
});