const Order = require('../models/work-order.model');
const estimacion = require('../models/order-estimate.model');
const V = require('../utils/validation');

const tipos = [
    'reparacion',
    'mantenimiento',
    'diagnostico'
];

const estados = [
    'pendiente',
    'diagnostico',
    'en_proceso',
    'esperando_repuestos',
    'listo',
    'entregado',
    'cancelado'
];


// VALIDACIONES

function validarObjeto(datos) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos))
        V.error('Los datos enviados no son válidos.');
}

function opcional(valor, campo, maximo) {
    return V.texto(valor, campo, maximo, false);
}

function idOpcional(valor, campo) {
    return valor == null || valor === ''
        ? null
        : V.id(valor, campo);
}

function validarTipo(valor) {
    const tipo = V.texto(valor, 'Tipo de trabajo', 30);

    if (!tipos.includes(tipo))
        V.error('El tipo de trabajo no es válido.');

    return tipo;
}

function validarFecha(valor) {
    if (valor == null || valor === '') return null;

    if (
        typeof valor !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(valor)
    )
        V.error('La fecha estimada no es válida.');

    const fecha = new Date(`${valor}T00:00:00Z`);

    if (
        Number.isNaN(fecha.getTime()) ||
        fecha.toISOString().slice(0, 10) !== valor ||
        valor < '1900-01-01'
    )
        V.error('La fecha estimada no es válida.');

    return valor;
}

function validarCostos(datos) {
    const mano_obra = V.precio(datos.mano_obra ?? 0);
    const costo_estimado = V.precio(datos.costo_estimado ?? 0);

    if (Number(costo_estimado) < Number(mano_obra))
        V.error('El costo estimado no puede ser menor que la mano de obra.');

    return { mano_obra, costo_estimado };
}

function datosComunes(datos) {
    validarObjeto(datos);

    return {
        tecnico_id: idOpcional(datos.tecnico_id, 'Técnico'),
        tipo: validarTipo(datos.tipo),
        motivo: V.texto(datos.motivo, 'Motivo de ingreso', 2000),
        fecha_estimada: validarFecha(datos.fecha_estimada),
        presupuesto_id: idOpcional(datos.presupuesto_id,'Presupuesto'),
        ...validarCostos(datos)
    };
}

function validarResponsable(usuario) {
    if (!usuario || usuario.rol !== 'admin')
        V.error('No tenés autorización para esta operación.', 403);

    return V.id(usuario.id, 'Responsable');
}


// CONSULTAS

exports.listar = async query => {
    const rango = require('../utils/fechas-locales').rango(query);
    const [ordenes, estadisticas] = await Promise.all([
        Order.listar(rango),
        Order.estadisticas()
    ]);

    return { ordenes, estadisticas };
};

exports.opciones = async () => {
    const [vehiculos, tecnicos] = await Promise.all([
        Order.listarVehiculos(),
        Order.listarTecnicos()
    ]);

    return { vehiculos, tecnicos };
};

exports.presupuestos = query => estimacion.opciones(
    V.id(query.vehiculo,'Vehículo'), idOpcional(query.orden,'Orden')
);

exports.detalle = async id => {
    id = V.id(id, 'Orden de trabajo');

    const orden = await Order.buscarPorId(id);

    if (!orden)
        V.error('La orden de trabajo no existe.', 404);

    const historial = await Order.historial(id);

    return { orden, historial };
};


// REGISTRO

exports.crear = async (datos, usuario) => {
    const usuarioId = validarResponsable(usuario);
    const comunes = datosComunes(datos);

    return Order.crear({
        ...comunes,
        vehiculo_cliente_id: V.id(
            datos.vehiculo_cliente_id,
            'Vehículo'
        )
    }, usuarioId);
};


// ACTUALIZACION

exports.actualizar = async (id, datos, usuario) => {
    const usuarioId = validarResponsable(usuario);
    const comunes = datosComunes(datos);

    return Order.actualizar(
        V.id(id, 'Orden de trabajo'),
        {
            ...comunes,

            diagnostico: opcional(
                datos.diagnostico,
                'Diagnóstico',
                5000
            ),

            trabajo_realizado: opcional(
                datos.trabajo_realizado,
                'Trabajo realizado',
                5000
            ),

            progreso: V.entero(
                datos.progreso,
                'Progreso',
                0,
                99
            )
        },
        usuarioId
    );
};


// ESTADOS

exports.cambiarEstado = async (id, datos, usuario) => {
    const usuarioId = validarResponsable(usuario);

    validarObjeto(datos);

    const nuevoEstado = V.texto(
        datos.estado,
        'Estado',
        30
    );

    if (!estados.includes(nuevoEstado))
        V.error('El estado seleccionado no es válido.');

    const observaciones = opcional(
        datos.observaciones,
        'Observaciones',
        2000
    );

    return Order.cambiarEstado(
        V.id(id, 'Orden de trabajo'),
        nuevoEstado,
        observaciones,
        usuarioId
    );
};