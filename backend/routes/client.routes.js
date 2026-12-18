const router = require('express').Router();
const client = require('../controllers/client.controller');

const {
    requerirSesion,
    requerirAdmin,
    validarCSRF
} = require('../middlewares/auth.middleware');

router.use(requerirSesion, requerirAdmin);

// CLIENTES

router.get('/clientes', client.listar);
router.get('/clientes/:id', client.detalle);
router.post('/clientes', validarCSRF, client.crear);
router.put('/clientes/:id', validarCSRF, client.actualizar);
router.patch('/clientes/:id/estado', validarCSRF, client.cambiarEstado);

// VEHICULOS FISICOS

router.post('/clientes/:id/vehiculos', validarCSRF, client.crearVehiculo);
router.put('/vehiculos-clientes/:id', validarCSRF, client.actualizarVehiculo);
router.patch('/vehiculos-clientes/:id/estado', validarCSRF, client.cambiarEstadoVehiculo);

// CATALOGO DE MODELOS

router.get('/modelos-vehiculos', client.listarModelos);
router.post('/modelos-vehiculos', validarCSRF, client.crearModelo);

router.use('/api', clientRoutes);

module.exports = router;