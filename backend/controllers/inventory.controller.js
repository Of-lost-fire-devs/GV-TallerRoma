const Inventory = require('../services/inventory.service');
const { responder } = require('../utils/http');

exports.consultar = responder(
    req => Inventory.consultar(req.params.id)
);

exports.ajustar = responder(
    req => Inventory.ajustar(
        req.params.id,
        req.body,
        req.usuario
    )
);

exports.estadisticas = responder(
    () => Inventory.estadisticas()
);

exports.establecer = responder(
    req => Inventory.establecer(
        req.params.id,
        req.body,
        req.usuario
    )
);