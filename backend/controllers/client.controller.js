const Client = require('../services/client.service');
const { responder } = require('../utils/http');

exports.listar = responder(() => Client.listar());

exports.detalle = responder(req =>
    Client.detalle(req.params.id)
);

exports.crear = responder(req =>
    Client.crear(req.body), 201
);

exports.actualizar = responder(req =>
    Client.actualizar(req.params.id, req.body)
);

exports.cambiarEstado = responder(req =>
    Client.cambiarEstado(req.params.id, req.body.activo)
);

exports.crearVehiculo = responder(req =>
    Client.crearVehiculo(req.params.id, req.body), 201
);

exports.actualizarVehiculo = responder(req =>
    Client.actualizarVehiculo(req.params.id, req.body)
);

exports.cambiarEstadoVehiculo = responder(req =>
    Client.cambiarEstadoVehiculo(req.params.id, req.body.activo)
);

exports.listarModelos = responder(() =>
    Client.listarModelos()
);

exports.crearModelo = responder(req =>
    Client.crearModelo(req.body), 201
);