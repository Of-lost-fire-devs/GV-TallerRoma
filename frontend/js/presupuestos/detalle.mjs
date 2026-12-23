import { $, moneda, escapar, claseEstado, texto, formatearFecha, renderizarColeccion,
    precioCentavos, formatearCentavos, unidadesSolicitadas, revisionCompleta } from './comun.mjs';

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

function crearProductoDetalle(p, mostrarConfirmacion = true) {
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

    if (mostrarConfirmacion && revisionCompleta(p)) {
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

export { mostrarDisponibilidad, crearProductoDetalle, renderizarProductosDetalle, renderizarHistorial };
