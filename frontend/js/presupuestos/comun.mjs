const $ = id => document.getElementById(id);
const API = document.body?.dataset.presupuestosApi || '/admin/api/presupuestos';

const estadosBase = [
    { codigo: 'pendiente', nombre: 'Sin revisión' },
    { codigo: 'en_revision', nombre: 'Revisado' },
    { codigo: 'respondido', nombre: 'Respondido' },
    { codigo: 'listo', nombre: 'Listo para retiro o envío' },
    { codigo: 'finalizado', nombre: 'Finalizado' },
    { codigo: 'cancelado', nombre: 'Cancelado' }
];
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
        if (!revisionCompleta(p)) return resumen;
        const cantidad = Number(p.cantidad_confirmada);
        resumen.unidades += cantidad;
        resumen.total += BigInt(cantidad) * precioCentavos(p.precio_confirmado);
        return resumen;
    }, { unidades: 0, total: 0n });
}

export {
    $, API, estadosBase, moneda, normalizar, escapar, numeroSolicitud, claseEstado, nombreEstado,
    texto, mensaje, formatearFecha, renderizarColeccion, precioValido, precioCentavos, formatearCentavos,
    unidadesSolicitadas, revisionCompleta, cantidadMaxima, stockModificado, resumenConfirmado
};
