const router = require('express').Router();

const order = require('../controllers/work-order.controller');
const photo = require('../controllers/work-order-photo.controller');
const part = require('../controllers/work-order-part.controller');

const { cargarFoto } = require('../middlewares/work-order-photo.middleware');

const {
    requerirSesion,
    requerirAdmin,
    validarCSRF
} = require('../middlewares/auth.middleware');

router.use(requerirSesion, requerirAdmin);

// ÓRDENES DE TRABAJO

router.get('/ordenes', order.listar);
router.get('/ordenes/opciones', order.opciones);
router.get('/ordenes/presupuestos', require('../utils/http').responder(
    req => require('../services/work-order.service').presupuestos(req.query)));
router.get('/ordenes/:id', order.detalle);

router.post('/ordenes', validarCSRF, order.crear);
router.put('/ordenes/:id', validarCSRF, order.actualizar);
router.patch('/ordenes/:id/estado', validarCSRF, order.cambiarEstado);
router.post('/ordenes/:id/recepcion', validarCSRF, require('../utils/http').responder(
    req => require('../services/recepcion.service').registrar(req.params.id,req.usuario)));

// EVIDENCIA FOTOGRÁFICA

router.get('/ordenes/:id/fotos', photo.listar);

router.get('/ordenes/:id/fotos/:fotoId/imagen', photo.imagen);

router.post('/ordenes/:id/fotos',
    cargarFoto, validarCSRF, photo.crear
);

// REPUESTOS POR ORDEN

router.get('/ordenes/:id/repuestos', part.listar);

router.get('/ordenes/:id/repuestos/disponibles', part.disponibles);

router.post('/ordenes/:id/repuestos', validarCSRF, part.agregar);

router.post('/ordenes/:id/repuestos/:repuestoId/devolver',
    validarCSRF, part.devolver
);

module.exports = router;