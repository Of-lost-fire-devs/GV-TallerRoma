const Part = require('../services/work-order-part.service');
const { responder } = require('../utils/http');

exports.listar = responder(
    req => Part.listar(req.params.id, req.usuario)
);

exports.disponibles = responder(
    req => Part.disponibles(req.params.id, req.usuario)
);

exports.agregar = responder(
    req => Part.agregar(req.params.id, req.body, req.usuario),
    201
);

exports.devolver = responder(
    req => Part.devolver(
        req.params.id,
        req.params.repuestoId,
        req.body,
        req.usuario
    )
);