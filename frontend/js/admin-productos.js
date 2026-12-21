'use strict';

const $ = id => document.getElementById(id);

const estado = {
    productos: [],
    pagina: 1,
    porPagina: 15
};

const filtros = [
    'buscarProducto',
    'filtroCategoria',
    'filtroMarca',
    'filtroEstado'
];

const moneda = new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 2
});

const escapar = valor => String(valor ?? '').replace(
    /[&<>"']/g,
    caracter => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[caracter]
);

const consultar = async url => {
    const respuesta = await fetch(url, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        cache: 'no-store'
    });

    if (respuesta.redirected) {
        window.location.href = '/login';
        throw new Error('La sesión ha expirado.');
    }

    if (!respuesta.headers.get('content-type')?.includes('application/json'))
        throw new Error('Respuesta inesperada del servidor.');

    const resultado = await respuesta.json();

    if (!respuesta.ok || !resultado.ok)
        throw new Error(resultado.mensaje || 'No se pudo completar la consulta.');

    return resultado.datos;
};

const mostrarMensaje = (mensaje, error = false) => {
    $('productosMensaje').textContent = mensaje;
    $('productosMensaje').classList.toggle('error', error);
};

const cargarOpciones = (id, opciones) => {
    const select = $(id);

    select.length = 1;

    opciones.forEach(opcion => {
        select.add(new Option(opcion.nombre, opcion.id));
    });
};

const actualizarEstadisticas = datos => {
    $('statTotal').textContent = datos.total;
    $('statActivos').textContent = datos.activos;
    $('statBajo').textContent = datos.stock_bajo;
    $('statAgotados').textContent = datos.agotados;
};

const normalizar = valor => String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const filtrarProductos = () => {
    const busqueda = normalizar($('buscarProducto').value.trim());
    const categoria = $('filtroCategoria').value;
    const marca = $('filtroMarca').value;
    const disponibilidad = $('filtroEstado').value;

    return estado.productos.filter(producto => {
        const coincideBusqueda = normalizar(
            `${producto.nombre} ${producto.codigo}`
        ).includes(busqueda);

        const coincideCategoria = !categoria ||
            String(producto.categoria_id) === categoria;

        const coincideMarca = !marca ||
            String(producto.marca_id) === marca;

        const coincideEstado =
            !disponibilidad ||
            (disponibilidad === 'activo' && producto.activo) ||
            (disponibilidad === 'inactivo' && !producto.activo) ||
            (disponibilidad === 'bajo' && producto.activo &&
                producto.stock > 0 && producto.stock <= 5) ||
            (disponibilidad === 'agotado' && producto.activo &&
                producto.stock === 0);

        return coincideBusqueda && coincideCategoria &&
            coincideMarca && coincideEstado;
    });
};

const claseStock = stock =>
    stock === 0 ? 'stock-agotado' :
    stock <= 5 ? 'stock-bajo' : 'stock-normal';

const imagenProducto = imagen => {
    if (!imagen ||
        !/^\/imgs\/productos\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(imagen))
        return '📦';

    return `<img src="${escapar(imagen)}" alt="" loading="lazy">`;
};

const crearFila = producto => `
    <tr>
        <td>
            <div class="producto-identidad">
                <div class="producto-imagen">
                    ${imagenProducto(producto.imagen)}
                </div>

                <div>
                    <strong>${escapar(producto.nombre)}</strong>
                    <small>${escapar(producto.codigo)}</small>
                </div>
            </div>
        </td>

        <td>${escapar(producto.categoria)}</td>
        <td>${escapar(producto.marca)}</td>

        <td class="producto-precio">
            ${moneda.format(Number(producto.precio))}
        </td>

        <td class="producto-stock ${claseStock(producto.stock)}">
            ${escapar(producto.stock)}
        </td>

        <td>
            <span class="producto-estado ${producto.activo ? 'activo' : 'inactivo'}">
                ${producto.activo ? 'Activo' : 'Desactivado'}
            </span>
        </td>

        <td>
            <div class="producto-acciones">

    <button class="producto-accion"
        data-accion="editar"
        data-id="${Number(producto.id)}"
        title="Editar producto"
        aria-label="Editar producto">✎</button>

    <button class="producto-accion gestionar-stock"
        data-accion="stock"
        data-id="${Number(producto.id)}"
        title="Gestionar stock"
        aria-label="Gestionar stock">📦</button>
        <button class="producto-accion compatibilidad"
    data-accion="compatibilidad"
    data-id="${Number(producto.id)}"
    title="Vehículos compatibles"
    aria-label="Vehículos compatibles">

    <svg viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round"
        aria-hidden="true">

        <path d="M5 17h14v-5l-2-6H7l-2 6z"/>
        <path d="M5 12h14M5 17v3M19 17v3"/>
        <path d="M8 15h1M15 15h1"/>

    </svg>

</button>

    <button class="producto-accion ${producto.activo ? 'desactivar' : 'activar'}"
        data-accion="estado"
        data-id="${Number(producto.id)}"
        title="${producto.activo ? 'Desactivar' : 'Activar'} producto"
        aria-label="${producto.activo ? 'Desactivar' : 'Activar'} producto">⏻</button>

    <button class="producto-accion eliminar"
    data-accion="eliminar"
    data-id="${Number(producto.id)}"
    title="Eliminar producto"
    aria-label="Eliminar producto">✕</button>

</div>
        </td>
    </tr>
`;

const renderizar = () => {
    const productos = filtrarProductos();

    const totalPaginas = Math.max(
        1, Math.ceil(productos.length / estado.porPagina)
    );

    estado.pagina = Math.min(estado.pagina, totalPaginas);

    const inicio = (estado.pagina - 1) * estado.porPagina;
    const visibles = productos.slice(inicio, inicio + estado.porPagina);

    $('tablaProductos').innerHTML = visibles.map(crearFila).join('');

    $('tablaProductos').querySelectorAll('img').forEach(img => {
        const reemplazar = () => img.replaceWith(
            document.createTextNode('📦')
        );

        img.addEventListener('error', reemplazar, { once: true });

        if (img.complete && !img.naturalWidth) reemplazar();
    });

    $('productosVacio').hidden = productos.length > 0;

    $('productosCantidad').textContent =
        `${productos.length} de ${estado.productos.length} productos`;

    $('paginaActual').textContent =
        `${estado.pagina} / ${totalPaginas}`;

    $('paginaAnterior').disabled = estado.pagina <= 1;
    $('paginaSiguiente').disabled = estado.pagina >= totalPaginas;
};

const cargarProductos = async () => {
    try {
        mostrarMensaje('Cargando inventario...');

        const [datos, opciones] = await Promise.all([
            consultar('/admin/api/productos'),
            consultar('/admin/api/productos/opciones')
        ]);

        estado.productos = datos.productos;

        actualizarEstadisticas(datos.estadisticas);

        cargarOpciones('filtroCategoria', opciones.categorias);
        cargarOpciones('filtroMarca', opciones.marcas);

        renderizar();
        $('nuevoProducto').disabled = false;
        mostrarMensaje('');

    } catch (error) {
        mostrarMensaje(error.message, true);
    }
};

filtros.forEach(id => {
    $(id).addEventListener(
        id === 'buscarProducto' ? 'input' : 'change',
        () => {
            estado.pagina = 1;
            renderizar();
        }
    );
});

$('limpiarFiltros').addEventListener('click', () => {
    filtros.forEach(id => $(id).value = '');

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

/* =========================
   GESTIÓN DE PRODUCTOS
========================= */

const csrf = document.querySelector(
    'meta[name="csrf-token"]'
).content;

const modalProducto = $('productoModal');
const formProducto = $('productoForm');

const modalClasificacion = $('clasificacionModal');
const formClasificacion = $('clasificacionForm');

let tipoClasificacion = '';
let guardandoProducto = false;
let guardandoClasificacion = false;
let cambiandoEstado = false;

const enviar = async (url, metodo, datos) => {
    const respuesta = await fetch(url, {
        method: metodo,
        credentials: 'same-origin',

        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
        },

        body: JSON.stringify({
            ...datos,
            _csrf: csrf
        })
    });

    if (respuesta.redirected) {
        window.location.href = '/login';
        throw new Error('La sesión ha expirado.');
    }

    if (respuesta.status === 403)
        throw new Error('Acceso denegado. Recargá la página.');

    if (!respuesta.headers.get('content-type')?.includes('application/json'))
        throw new Error('Respuesta inesperada del servidor.');

    const resultado = await respuesta.json();

    if (!respuesta.ok || !resultado.ok)
        throw new Error(resultado.mensaje || 'No se pudo guardar.');

    return resultado.datos;
};

const cargarSelectFormulario = (id, opciones, seleccionado = '') => {
    const select = $(id);

    select.replaceChildren(
        new Option('Seleccionar...', '')
    );

    opciones.forEach(opcion => {
        select.add(new Option(opcion.nombre, opcion.id));
    });

    select.value = String(seleccionado);
};

const cargarClasificaciones = async (categoria = '', marca = '') => {
    const opciones = await consultar('/admin/api/productos/opciones');

    cargarSelectFormulario(
        'productoCategoria', opciones.categorias, categoria
    );

    cargarSelectFormulario(
        'productoMarca', opciones.marcas, marca
    );
};

const abrirProducto = async (producto = null) => {
    if (modalProducto.open) return;

    formProducto.reset();
    $('productoFormMensaje').textContent = '';

    const editar = Boolean(producto);

    $('productoModalTitulo').textContent =
        editar ? 'Editar producto' : 'Nuevo producto';

    $('guardarProducto').textContent =
        editar ? 'Guardar cambios' : 'Guardar producto';

    $('productoStockCampo').hidden = editar;

    formProducto.elements.stock.disabled = editar;
    formProducto.elements.stock.required = !editar;

    try {
        await cargarClasificaciones(
            producto?.categoria_id ?? '',
            producto?.marca_id ?? ''
        );

        if (editar) {
            const campos = [
                'id', 'codigo', 'nombre',
                'descripcion', 'precio', 'imagen'
            ];

            campos.forEach(campo => {
                formProducto.elements[campo].value =
                    producto[campo] ?? '';
            });
        }

        prepararImagen(producto?.imagen ?? '');

        if (!modalProducto.open)
            modalProducto.showModal();

    } catch (error) {
        mostrarMensaje(error.message, true);
    }
};

const cerrarProducto = () => {
    if (!guardandoProducto && !guardandoClasificacion)
        modalProducto.close();
};

$('nuevoProducto').addEventListener('click', () => abrirProducto());

$('cerrarProductoModal').addEventListener('click', cerrarProducto);
$('cancelarProducto').addEventListener('click', cerrarProducto);

modalProducto.addEventListener('cancel', evento => {
    if (guardandoProducto || guardandoClasificacion)
        evento.preventDefault();
});


/* Guardar producto */

formProducto.addEventListener('submit', async evento => {
    evento.preventDefault();

    if (guardandoProducto) return;

    const datos = Object.fromEntries(new FormData(formProducto));
    const id = datos.id;

    delete datos.id;

    guardandoProducto = true;
    $('guardarProducto').disabled = true;
    $('productoFormMensaje').textContent = '';

    try {
    datos.imagen = await subirImagenProducto();

    await enviar(
        id ? `/admin/api/productos/${id}` : '/admin/api/productos',
        id ? 'PUT' : 'POST',
        datos
    );

        modalProducto.close();

        estado.pagina = 1;

        await cargarProductos();

        if (!$('productosMensaje').classList.contains('error'))
            mostrarMensaje(
                id ? 'Producto actualizado correctamente.'
                   : 'Producto registrado correctamente.'
            );

    } catch (error) {
        $('productoFormMensaje').textContent = error.message;

    } finally {
        guardandoProducto = false;
        $('guardarProducto').disabled = false;
    }
});


/* Crear categorías y marcas */

formProducto.querySelectorAll('[data-clasificacion]').forEach(boton => {
    boton.addEventListener('click', () => {
        if (guardandoProducto || modalClasificacion.open) return;

        tipoClasificacion = boton.dataset.clasificacion;

        formClasificacion.reset();
        $('clasificacionMensaje').textContent = '';

        $('clasificacionTitulo').textContent =
            tipoClasificacion === 'categorias'
                ? 'Nueva categoría'
                : 'Nueva marca';

        modalClasificacion.showModal();
    });
});

$('cerrarClasificacion').addEventListener('click', () => {
    if (!guardandoClasificacion)
        modalClasificacion.close();
});

modalClasificacion.addEventListener('cancel', evento => {
    if (guardandoClasificacion)
        evento.preventDefault();
});

formClasificacion.addEventListener('submit', async evento => {
    evento.preventDefault();

    if (guardandoClasificacion) return;

    const datos = Object.fromEntries(
        new FormData(formClasificacion)
    );

    guardandoClasificacion = true;
    $('guardarClasificacion').disabled = true;
    $('clasificacionMensaje').textContent = '';

    try {
        const registro = await enviar(
            `/admin/api/clasificaciones/${tipoClasificacion}`,
            'POST',
            datos
        );

        const esCategoria = tipoClasificacion === 'categorias';

        const select = $(
            esCategoria ? 'productoCategoria' : 'productoMarca'
        );

        const filtro = $(
            esCategoria ? 'filtroCategoria' : 'filtroMarca'
        );

        select.add(new Option(registro.nombre, registro.id));
        filtro.add(new Option(registro.nombre, registro.id));

        select.value = String(registro.id);

        modalClasificacion.close();

    } catch (error) {
        $('clasificacionMensaje').textContent = error.message;

    } finally {
        guardandoClasificacion = false;
        $('guardarClasificacion').disabled = false;
    }
});


/* Acciones del inventario */

$('tablaProductos').addEventListener('click', async evento => {
    const boton = evento.target.closest('[data-accion]');

    if (!boton || cambiandoEstado) return;

    const producto = estado.productos.find(
        p => Number(p.id) === Number(boton.dataset.id)
    );

    if (!producto) return;

    if (boton.dataset.accion === 'compatibilidad') {
    await abrirCompatibilidades(producto);
    return;
}

    if (boton.dataset.accion === 'stock') {
    await abrirStock(producto);
    return;
}

if (boton.dataset.accion === 'eliminar') {
    await eliminarProducto(producto, boton);
    return;
}

    if (boton.dataset.accion === 'editar') {
        await abrirProducto(producto);
        return;
    }

    if (boton.dataset.accion === 'estado') {
        const activo = !producto.activo;

        const confirmar = window.confirm(
            `¿Querés ${activo ? 'activar' : 'desactivar'} "${producto.nombre}"?`
        );

        if (!confirmar) return;

        cambiandoEstado = true;
        boton.disabled = true;

        try {
            await enviar(
                `/admin/api/productos/${producto.id}/estado`,
                'PATCH',
                { activo }
            );

            await cargarProductos();

            if (!$('productosMensaje').classList.contains('error'))
                mostrarMensaje(
                    activo ? 'Producto activado correctamente.'
                           : 'Producto desactivado correctamente.'
                );

        } catch (error) {
            mostrarMensaje(error.message, true);

        } finally {
            cambiandoEstado = false;
            boton.disabled = false;
        }
    }
});

/* =========================
   GESTIÓN DE STOCK
========================= */

const modalStock = $('stockModal');
const formStock = $('stockForm');

let productoStock = null;
let guardandoStock = false;
let consultandoStock = false;

const calcularStock = () => {
    if (!productoStock) return;

    const tipo = $('stockTipo').value;
    const valor = $('stockCantidad').value;
    const cantidad = Number(valor);
    const actual = Number(productoStock.stock);

    const correccion = tipo === 'correccion';

    $('stockCantidad').min = correccion ? 0 : 1;

    $('stockCantidadEtiqueta').textContent =
        correccion ? 'Nuevo stock total' : 'Cantidad de unidades';

    const resultado =
        tipo === 'entrada' ? actual + cantidad :
        tipo === 'salida' ? actual - cantidad :
        cantidad;

    const valido =
        valor.trim() !== '' &&
        Number.isInteger(cantidad) &&
        cantidad >= (correccion ? 0 : 1) &&
        resultado >= 0 &&
        resultado <= 2147483647;

    $('stockResultado').textContent =
        valido ? resultado : '—';

    $('stockResultado').className =
        valido ? claseStock(resultado) : 'stock-agotado';

    $('guardarStock').classList.toggle('roma-sumar', tipo === 'entrada');
    $('guardarStock').disabled = !valido || guardandoStock;

    $('stockMensaje').textContent = valido
        ? ''
        : 'La cantidad ingresada no es válida o supera el stock permitido.';

    return valido;
};

const abrirStock = async producto => {
    if (modalStock.open || consultandoStock) return;

    consultandoStock = true;

    try {
        productoStock = await consultar(
            `/admin/api/inventario/${producto.id}`
        );

        formStock.reset();

        $('stockProducto').textContent =
            `${productoStock.nombre} · ${productoStock.codigo}`;

        $('stockActual').textContent = productoStock.stock;

        $('stockMensaje').textContent = '';

        calcularStock();

        modalStock.showModal();

    } catch (error) {
        mostrarMensaje(error.message, true);

    } finally {
        consultandoStock = false;
    }
};

$('stockTipo').addEventListener('change', calcularStock);
$('stockCantidad').addEventListener('input', calcularStock);

const cerrarStock = () => {
    if (!guardandoStock)
        modalStock.close();
};

$('cerrarStock').addEventListener('click', cerrarStock);
$('cancelarStock').addEventListener('click', cerrarStock);

modalStock.addEventListener('cancel', evento => {
    if (guardandoStock)
        evento.preventDefault();
});

formStock.addEventListener('submit', async evento => {
    evento.preventDefault();

    if (guardandoStock || !calcularStock()) return;

    const datos = Object.fromEntries(
        new FormData(formStock)
    );

    const metodo =
        datos.tipo === 'correccion' ? 'PUT' : 'POST';
    if (metodo === 'PUT') datos.stock_visto = productoStock.stock;

    if (datos.tipo === 'correccion' && !window.confirm(
        `¿Establecer el stock total en ${datos.cantidad} unidades?`
    )) return;

    guardandoStock = true;
    $('guardarStock').disabled = true;

    try {
        await enviar(
            `/admin/api/inventario/${productoStock.id}`,
            metodo,
            datos
        );

        modalStock.close();

        await cargarProductos();

        if (!$('productosMensaje').classList.contains('error'))
            mostrarMensaje('Stock actualizado correctamente.');

    } catch (error) {
        $('stockMensaje').textContent = error.message;

    } finally {
        guardandoStock = false;
        $('guardarStock').disabled = false;
    }
});


/* =========================
   ELIMINAR PRODUCTO
========================= */

const eliminarProducto = async (producto, boton) => {
    if (cambiandoEstado) return;

    const confirmar = window.confirm(
        `¿Eliminar definitivamente "${producto.nombre}"?\n\n` +
        `Código: ${producto.codigo}\n` +
        `Stock: ${producto.stock} unidades\n\n` +
        'Esta acción no se puede deshacer.'
    );

    if (!confirmar) return;

    cambiandoEstado = true;
    boton.disabled = true;

    try {
        await enviar(
            `/admin/api/productos/${producto.id}`,
            'DELETE',
            {}
        );

        await cargarProductos();

        if (!$('productosMensaje').classList.contains('error'))
            mostrarMensaje('Producto eliminado correctamente.');

    } catch (error) {
        mostrarMensaje(error.message, true);

    } finally {
        cambiandoEstado = false;
        boton.disabled = false;
    }
};

cargarProductos();