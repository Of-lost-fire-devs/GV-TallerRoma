const Product = require('../models/product.model');
const V = require('../utils/validation');

exports.consultar = async id => {
    const producto = await Product.buscarPorId(V.id(id));

    if (!producto)
        V.error('Producto no encontrado.', 404);

    return {
        id: producto.id,
        codigo: producto.codigo,
        nombre: producto.nombre,
        stock: producto.stock,
        activo: producto.activo,
        estado: producto.stock === 0
            ? 'agotado'
            : producto.stock <= 5
                ? 'bajo'
                : 'normal'
    };
};

exports.ajustar = async (id, datos) => {
    const productoId = V.id(id);

    const cantidad = V.entero(
        datos.cantidad, 'Cantidad', 1
    );

    if (!['entrada', 'salida'].includes(datos.tipo))
        V.error('El tipo de movimiento no es válido.');

    const producto = await Product.buscarPorId(productoId);

    if (!producto)
        V.error('Producto no encontrado.', 404);

    const movimiento = datos.tipo === 'entrada'
        ? cantidad
        : -cantidad;

    const actualizado = await Product.ajustarStock(
        productoId, movimiento
    );

    if (!actualizado)
        V.error('Stock insuficiente o producto no disponible.', 409);

    return actualizado;
};

exports.estadisticas = () => Product.estadisticas();

exports.establecer = async (id, datos) => {
    const productoId = V.id(id);

    const cantidad = V.entero(
        datos.cantidad, 'Stock', 0
    );

    const producto = await Product.establecerStock(
        productoId, cantidad
    );

    if (!producto)
        V.error('Producto no encontrado.', 404);

    return producto;
};