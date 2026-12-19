const express = require('express');
const path = require('path');
const session = require('express-session');
const db = require('./config/database');
const storage = require('./config/storage');
const PgStore = require('connect-pg-simple')(session);

const authRoutes = require('./routes/auth.routes');
const adminRoutes = require('./routes/admin.routes');
const { cargarUsuario } = require('./middlewares/auth.middleware');

const app = express();
const PORT = Number(process.env.PORT ?? '3002');
const HOST = process.env.HOST || '0.0.0.0';
const trustedProxy = process.env.TRUST_PROXY?.trim();

if (trustedProxy) app.set('trust proxy', trustedProxy);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use('/imgs/productos',
    express.static(storage.productos, { index: false, redirect: false }),
    (_req, res) => res.sendStatus(404));
app.use(express.static(storage.frontend, { index: false }));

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

app.get('/prueba-servidor', (req, res) => {
    res.json({ ok: true, sistema: 'Taller Roma' });
});

app.use(cargarUsuario);

app.get('/', (req, res) => res.redirect('/login'));

app.use('/admin', adminRoutes);
app.use('/tecnico', require('./routes/technician.routes'));
app.use('/', authRoutes);

async function iniciarServidor() {
    try {
        if (!process.env.SESSION_SECRET)
            throw new Error('Falta SESSION_SECRET en .env');

        if (!/^[0-9]+$/.test(process.env.PORT ?? '3002') || PORT < 1 || PORT > 65535)
            throw new Error('PORT debe ser un entero entre 1 y 65535');

        await storage.inicializar();

        await db.query('SELECT 1');

        console.log('PostgreSQL conectado: Taller Roma');

        app.listen(PORT, HOST, () => {
            console.log(`Taller Roma escucha en ${HOST}:${PORT}`);
        });
    } catch (error) {
        console.error('Error al iniciar:', error.message);
        await db.end();
        process.exit(1);
    }
}

iniciarServidor();