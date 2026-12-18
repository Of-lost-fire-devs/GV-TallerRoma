const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const auth = require('../controllers/auth.controller');
const { validarCSRF } = require('../middlewares/auth.middleware');

const limite = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    message: 'Demasiados intentos. Volvé a intentar en 15 minutos.'
});

router.get(['/login', '/registro'], auth.mostrar);

router.post('/login', limite, validarCSRF, auth.login);
router.post('/registro', limite, validarCSRF, auth.registrar);
router.post('/logout', validarCSRF, auth.logout);

module.exports = router;