const router = require('express').Router();
const budget = require('../controllers/budget.controller');
const admin = require('../controllers/admin.controller');
const { requerirSesion, validarCSRF } = require('../middlewares/auth.middleware');

router.use(requerirSesion, (req,res,next) => {
    if (req.usuario.rol !== 'tecnico') return res.status(403).send('Acceso no autorizado.');
    res.set('Cache-Control', 'no-store');
    next();
});

router.get('/', async (req,res) => {
    const base = await admin.panel('Presupuestos asignados', 'presupuestos', req.usuario.id);
    const panel = {...base, inicio:'/tecnico', etiqueta:'TÉCNICO', grupo:'TALLER ROMA',
        notificacionesUrl:'/tecnico#avisos', menu:[
            {id:'trabajos',nombre:'Mis trabajos',icono:'🔧',url:'/tecnico'},
            {id:'presupuestos',nombre:'Presupuestos asignados',icono:'📋',url:'/tecnico/presupuestos'},
            {id:'pagos',nombre:'Cobros y pagos',icono:'💰',url:'/tecnico/pagos'}
        ]};
    res.render('admin/presupuestos', { panel, soloAsignados: true });
});

router.get('/api', budget.listar);
router.get('/api/estados', budget.estados);
router.get('/api/:id', budget.detalle);
router.patch('/api/:id/visto', validarCSRF, budget.marcarVisto);
router.patch('/api/:id/revision', validarCSRF, budget.revisar);
router.post('/api/:id/respuesta', validarCSRF, budget.responder);

module.exports = router;
