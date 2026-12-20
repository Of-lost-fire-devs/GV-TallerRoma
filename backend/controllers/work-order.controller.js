const Order = require('../services/work-order.service');
const { responder } = require('../utils/http');


// CONSULTAS

exports.listar = responder(req =>
    Order.listar(req.query)
);

exports.opciones = responder(() =>
    Order.opciones()
);

exports.detalle = responder(req =>
    Order.detalle(req.params.id)
);


// REGISTRO

exports.crear = responder(req =>
    Order.crear(req.body, req.usuario),
    201
);


// ACTUALIZACION

exports.actualizar = responder(req =>
    Order.actualizar(
        req.params.id,
        req.body,
        req.usuario
    )
);


// ESTADOS

exports.cambiarEstado = responder(req =>
    Order.cambiarEstado(
        req.params.id,
        req.body,
        req.usuario
    )
);