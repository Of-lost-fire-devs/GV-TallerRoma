const express = require('express');
const path = require('path');
const session = require('express-session');
const db = require('./config/database');
const PgStore = require('connect-pg-simple')(session);

const authRoutes = require('./routes/auth.routes');
const adminRoutes = require('./routes/admin.routes');
const { cargarUsuario } = require('./middlewares/auth.middleware');

const app = express();
const PORT = Number(process.env.PORT) || 3002;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, '../frontend'), { index: false }));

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
app.use('/', authRoutes);

async function iniciarServidor() {
    try {
        if (!process.env.SESSION_SECRET)
            throw new Error('Falta SESSION_SECRET en .env');

        if (PORT !== 3002)
            throw new Error('Puerto no autorizado para Taller Roma');

        await db.query('SELECT 1');

        console.log('PostgreSQL conectado: Taller Roma');

        app.listen(PORT, () => {
            console.log(`Taller Roma funcionando en http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error('Error al iniciar:', error.message);
        await db.end();
        process.exit(1);
    }
}

iniciarServidor();