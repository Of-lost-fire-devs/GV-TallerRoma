const Product = require('../models/product.model');
const V = require('../utils/validation');

// VALIDACIONES

function validarAdmin(usuario) {
    if (!usuario || usuario.rol !== 'admin')
        V.error('Administrador no autorizado.', 403);

    return V.id(usuario.id, 'Administrador');
}

function validarDatos(datos) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos))
        V.error('Los datos enviados no son válidos.');
}

function validarMotivo(datos, predeterminado) {
    return V.texto(datos.motivo, 'Motivo', 250, false)
        || predeterminado;
}

// CONSULTAR PRODUCTO

exports.consultar = async id => {
    const producto = await Product.buscarPorId(V.id(id));

    if (!producto)
        V.error('Producto no encontrado.', 404);

    return {
        id: producto.id,
        codigo: producto.codigo,
        nombre: producto.nombre,
        stock: producto.stock,
        stock_minimo: producto.stock_minimo,
        activo: producto.activo,

        estado: producto.stock === 0
            ? 'agotado'
            : producto.stock <= producto.stock_minimo
                ? 'bajo'
                : 'normal'
    };
};

// ENTRADAS Y SALIDAS

exports.ajustar = async (id, datos, usuario) => {
    const usuarioId = validarAdmin(usuario);

    validarDatos(datos);

    const productoId = V.id(id, 'Producto');

    const cantidad = V.entero(
        datos.cantidad, 'Cantidad', 1
    );

    if (!['entrada', 'salida'].includes(datos.tipo))
        V.error('El tipo de movimiento no es válido.');

    const entrada = datos.tipo === 'entrada';

    const motivo = validarMotivo(
        datos,
        entrada
            ? 'Entrada manual de inventario.'
            : 'Salida manual de inventario.'
    );

    return Product.ajustarStock(
        productoId,
        entrada ? cantidad : -cantidad,
        usuarioId,
        motivo
    );
};

// CORRECCIÓN DIRECTA

exports.establecer = async (id, datos, usuario) => {
    const usuarioId = validarAdmin(usuario);

    validarDatos(datos);

    return Product.establecerStock(
        V.id(id, 'Producto'),
        V.entero(datos.cantidad, 'Stock', 0),
        usuarioId,
        validarMotivo(datos, 'Corrección manual de existencias.'),
        V.entero(datos.stock_visto, 'Stock observado', 0)
    );
};

// ESTADÍSTICAS

exports.estadisticas = () => Product.estadisticas();