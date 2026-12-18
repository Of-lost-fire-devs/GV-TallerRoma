const Classification = require('../services/classification.service');
const V = require('../utils/validation');
const { responder } = require('../utils/http');

const obtenerServicio = tipo => {
    if (!['categorias', 'marcas', 'vehiculos'].includes(tipo))
        V.error('Clasificación no encontrada.', 404);

    return Classification[tipo];
};

exports.listar = responder(req =>
    obtenerServicio(req.params.tipo).listar()
);

exports.crear = responder(req =>
    obtenerServicio(req.params.tipo).crear(req.body),
    201
);

exports.actualizar = responder(req =>
    obtenerServicio(req.params.tipo).actualizar(
        req.params.id, req.body
    )
);