const Product = require('../services/product.service');
const Classification = require('../services/classification.service');
const { responder } = require('../utils/http');

exports.listar = responder(async () => {
    const [productos, estadisticas] = await Promise.all([
        Product.listar(),
        Product.estadisticas()
    ]);

    return { productos, estadisticas };
});

exports.detalle = responder(async req => {
    const producto = await Product.buscarPorId(req.params.id);

    const compatibilidades =
        await Product.listarCompatibilidades(producto.id);

    return { producto, compatibilidades };
});

exports.opciones = responder(async () => {
    const [categorias, marcas, vehiculos] = await Promise.all([
        Classification.categorias.listar(),
        Classification.marcas.listar(),
        Classification.vehiculos.listar()
    ]);

    return { categorias, marcas, vehiculos };
});

exports.crear = responder(
    req => Product.crear(req.body), 201
);

exports.actualizar = responder(
    req => Product.actualizar(req.params.id, req.body)
);

exports.cambiarEstado = responder(
    req => Product.cambiarEstado(req.params.id, req.body.activo)
);

exports.agregarCompatibilidad = responder(
    req => Product.agregarCompatibilidad(req.params.id, req.body),
    201
);

exports.quitarCompatibilidad = responder(
    req => Product.quitarCompatibilidad(req.params.id, req.body)
);

exports.eliminar = responder(
    req => Product.eliminar(req.params.id)
);