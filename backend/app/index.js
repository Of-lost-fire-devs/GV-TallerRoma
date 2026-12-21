const express = require('express');
const path = require('path');
const session = require('express-session');
const db = require('../config/database');
const storage = require('../config/storage');
const PgStore = require('connect-pg-simple')(session);

const authRoutes = require('../routes/auth.routes');
const adminRoutes = require('../routes/admin.routes');
const { cargarUsuario, prepararCSRF } = require('../middlewares/auth.middleware');

const app = express();
const { whatsappLink } = require('../config/contact');
app.locals.whatsappUrl = whatsappLink(process.env.WHATSAPP_NUMBER);
if (process.env.WHATSAPP_NUMBER?.trim() && !app.locals.whatsappUrl)
    console.warn('WhatsApp desactivado: WHATSAPP_NUMBER debe ser un número internacional sin separadores.');
const trustedProxy = process.env.TRUST_PROXY?.trim();

if (trustedProxy) app.set('trust proxy', trustedProxy);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

app.disable('x-powered-by');
app.use('/imgs/productos',
    express.static(storage.productos, { index: false, redirect: false }),
    (_req, res) => res.sendStatus(404));
app.use(express.static(storage.frontend, { index: false }));

// No guardar HTML, datos privados ni respuestas de sesión para uso sin red.
app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
app.get('/prueba-servidor', async (_req, res) => {
    try {
        await db.query('SELECT 1');
        res.json({ ok: true, sistema: 'Taller Roma' });
    } catch {
        res.status(503).json({ ok: false, sistema: 'Taller Roma' });
    }
});
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use(session({
    name: 'tallerroma.sid',
    store: new PgStore({
        pool: db,
        createTableIfMissing: true
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 24 * 60 * 60 * 1000
    }
}));

app.use(cargarUsuario);
app.use(require('../routes/publico.routes'));
app.use(prepararCSRF);

app.use('/admin', adminRoutes);
app.use('/tecnico/presupuestos', require('../routes/budget-technician.routes'));
app.use('/tecnico', require('../routes/technician.routes'));
app.use('/cliente', require('../routes/portal.routes'));
app.use('/', authRoutes);
app.use(require('../routes/cuenta.routes'));

app.use((req, res, next) => {
    if (req.method !== 'GET' || /(?:^|\/)api(?:\/|$)/.test(req.path) || !req.get('Accept')?.includes('text/html'))
        return next();
    return res.status(404).render('pages/no-encontrada');
});

module.exports = app;
