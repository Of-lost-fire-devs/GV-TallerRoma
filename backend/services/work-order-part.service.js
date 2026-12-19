const Part = require('../models/work-order-part.model');
const Order = require('../models/work-order.model');
const V = require('../utils/validation');

const estadosCerrados = ['listo', 'entregado', 'cancelado'];

// VALIDACIONES

function validarUsuario(usuario) {
    if (!usuario || usuario.rol !== 'admin')
        V.error('No tenés permisos para realizar esta operación.', 403);

    return V.id(usuario.id, 'Usuario');
}

function validarDatos(datos) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos))
        V.error('Los datos enviados no son válidos.');
}

async function obtenerOrden(id) {
    const orden = await Order.buscarPorId(V.id(id, 'Orden'));

    if (!orden)
        V.error('Orden de trabajo no encontrada.', 404);

    return orden;
}

// CONSULTAS

exports.listar = async (id, usuario) => {
    validarUsuario(usuario);

    const orden = await obtenerOrden(id);

    const [repuestos, resumen] = await Promise.all([
        Part.listar(orden.id),
        Part.resumen(orden.id)
    ]);

    return { repuestos, resumen };
};

exports.disponibles = async (id, usuario) => {
    validarUsuario(usuario);

    const orden = await obtenerOrden(id);

    if (estadosCerrados.includes(orden.estado))
        V.error('La orden no permite agregar repuestos.', 409);

    return Part.listarDisponibles();
};

// REGISTRO

exports.agregar = async (id, datos, usuario) => {
    const usuarioId = validarUsuario(usuario);

    validarDatos(datos);

    return Part.agregar(
        V.id(id, 'Orden'),
        V.id(datos.producto_id, 'Repuesto'),
        V.entero(datos.cantidad, 'Cantidad', 1),
        usuarioId
    );
};

// DEVOLUCIÓN

exports.devolver = async (id, repuestoId, datos, usuario) => {
    const usuarioId = validarUsuario(usuario);

    validarDatos(datos);

    return Part.devolver(
        V.id(id, 'Orden'),
        V.id(repuestoId, 'Registro de repuesto'),
        usuarioId,
        V.texto(datos.motivo, 'Motivo de devolución', 250)
    );
};