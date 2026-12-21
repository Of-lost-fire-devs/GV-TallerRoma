const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const auth = require('../controllers/auth.controller');
const { validarCSRF } = require('../middlewares/auth.middleware');

const limite = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    message: 'Demasiados intentos. Volvé a intentar en 15 minutos.'
});

router.get('/login', auth.mostrar);
router.post('/login', limite, validarCSRF, auth.login);
router.get('/registro',auth.registro);
router.post('/registro',validarCSRF,rateLimit({windowMs:15*60_000,limit:6,standardHeaders:'draft-8',legacyHeaders:false,
    message:'Demasiadas solicitudes. Volvé a intentar en 15 minutos.'}),auth.solicitar);
router.get('/registro/verificar',auth.verificar);
router.post('/registro/verificar',limite,validarCSRF,auth.confirmarRegistro);
router.post('/logout', validarCSRF, auth.logout);

module.exports = router;