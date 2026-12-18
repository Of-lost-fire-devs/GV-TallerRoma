const Budget = require('../services/budget.service');
const { responder } = require('../utils/http');

// CREAR SOLICITUD PÚBLICA

exports.crear = responder(req => Budget.crear(req.body, req.usuario), 201);

// CONSULTAS GENERALES

exports.listar = responder(async () => {
    const [presupuestos, estadisticas] = await Promise.all([
        Budget.listar(),
        Budget.estadisticas()
    ]);

    return { presupuestos, estadisticas };
});

exports.detalle = responder(req => Budget.detalle(req.params.id));
exports.estados = responder(() => Budget.listarEstados());
exports.estadisticas = responder(() => Budget.estadisticas());

// OPERACIONES ADMINISTRATIVAS

exports.revisar = responder(req =>
    Budget.revisar(req.params.id, req.body, req.usuario)
);

exports.responder = responder(req =>
    Budget.responder(req.params.id, req.body, req.usuario), 201
);

exports.cambiarEstado = responder(req =>
    Budget.cambiarEstado(req.params.id, req.body, req.usuario)
);