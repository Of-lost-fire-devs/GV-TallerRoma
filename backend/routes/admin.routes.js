const express = require('express');

const admin = require('../controllers/admin.controller');
const product = require('../controllers/product.controller');
const inventory = require('../controllers/inventory.controller');
const classification = require('../controllers/classification.controller');
const image = require('../controllers/image.controller');
const budget = require('../controllers/budget.controller');
const clientRoutes = require('./client.routes');
const workOrderRoutes = require('./work-order.routes');

const { recibirImagen } = require('../middlewares/upload.middleware');
const { requerirSesion, requerirAdmin, validarCSRF } = require('../middlewares/auth.middleware');

const router = express.Router();

router.use(requerirSesion, requerirAdmin);
router.use(require('./operations.routes'));
router.use(require('./portal-admin.routes'));

// PÁGINAS ADMINISTRATIVAS

router.get('/', admin.dashboard);
router.post('/caja/retiros', validarCSRF, admin.retirarCaja);
router.post('/caja/retiros/:id/anular', validarCSRF, admin.anularRetiro);
router.get('/productos', admin.productos);
router.get('/productos/vidriera', admin.vidriera);
router.post('/productos/vidriera', validarCSRF, admin.guardarVidriera);
router.post('/productos/vidriera/:id', validarCSRF, admin.guardarVidriera);
router.get('/presupuestos', admin.presupuestos);

router.get('/clientes', admin.clientes);
router.get('/ordenes', admin.ordenes);

// PRODUCTOS

router.get('/api/productos', product.listar);
router.get('/api/productos/opciones', product.opciones);
router.get('/api/productos/:id', product.detalle);
router.post('/api/productos', validarCSRF, product.crear);
router.put('/api/productos/:id', validarCSRF, product.actualizar);
router.patch('/api/productos/:id/estado', validarCSRF, product.cambiarEstado);
router.delete('/api/productos/:id', validarCSRF, product.eliminar);

// COMPATIBILIDADES

router.post('/api/productos/:id/compatibilidades', validarCSRF, product.agregarCompatibilidad);
router.delete('/api/productos/:id/compatibilidades', validarCSRF, product.quitarCompatibilidad);

// INVENTARIO

router.get('/api/inventario/estadisticas', inventory.estadisticas);
router.get('/api/inventario/:id', inventory.consultar);
router.post('/api/inventario/:id', validarCSRF, inventory.ajustar);
router.put('/api/inventario/:id', validarCSRF, inventory.establecer);

// CLASIFICACIONES

router.get('/api/clasificaciones/:tipo', classification.listar);
router.post('/api/clasificaciones/:tipo', validarCSRF, classification.crear);
router.put('/api/clasificaciones/:tipo/:id', validarCSRF, classification.actualizar);

// IMÁGENES

router.post('/api/imagenes', recibirImagen, validarCSRF, image.subir);

// PRESUPUESTOS

router.get('/api/presupuestos', budget.listar);
router.get('/api/presupuestos/estados', budget.estados);
router.get('/api/presupuestos/estadisticas', budget.estadisticas);
router.get('/api/presupuestos/:id', budget.detalle);
router.patch('/api/presupuestos/:id/visto', validarCSRF, budget.marcarVisto);
router.patch('/api/presupuestos/:id/revision', validarCSRF, budget.revisar);
router.post('/api/presupuestos/:id/respuesta', validarCSRF, budget.responder);
router.patch('/api/presupuestos/:id/estado', validarCSRF, budget.cambiarEstado);

router.use('/api', clientRoutes);
router.use('/api', workOrderRoutes);

module.exports = router;