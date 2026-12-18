const express = require('express');
const { rateLimit } = require('express-rate-limit');

const budget = require('../controllers/budget.controller');

const {
    validarCSRF
} = require('../middlewares/auth.middleware');

const router = express.Router();

// =====================================
// PROTECCIÓN CONTRA ENVÍOS EXCESIVOS
// =====================================

const limiteSolicitudes = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,

    handler: (req, res) => {
        res.status(429).json({
            ok: false,
            mensaje: 'Demasiadas solicitudes. Intentá nuevamente más tarde.'
        });
    }
});

// =====================================
// CREAR PRESUPUESTO
// =====================================

router.post(
    '/',
    validarCSRF,
    limiteSolicitudes,
    budget.crear
);

module.exports = router;