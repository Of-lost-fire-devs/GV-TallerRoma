const db = require('./config/database');
const storage = require('./config/storage');
const PORT = Number(process.env.PORT ?? '3002');
const HOST = process.env.HOST || '127.0.0.1';

async function iniciarServidor() {
    try {
        if (!process.env.SESSION_SECRET)
            throw new Error('Falta SESSION_SECRET en .env');

        if (!/^[0-9]+$/.test(process.env.PORT ?? '3002') || PORT < 1 || PORT > 65535)
            throw new Error('PORT debe ser un entero entre 1 y 65535');

        await storage.inicializar();

        await require('./config/vidriera').inicializar();
        await require('./config/suscripciones').inicializar();
        await require("./services/registro-correo.service").inicializar();

        console.log('PostgreSQL conectado: Taller Roma');

        const servidor = require('./app').listen(PORT, HOST, () => {
            console.log(`Taller Roma escucha en ${HOST}:${PORT}`);
        });
        servidor.once('error', finalizar);
        for (const senal of ['SIGINT', 'SIGTERM'])
            process.once(senal, () => servidor.close(() => finalizar()));
    } catch (error) {
        await finalizar(error);
    }
}

async function finalizar(error) {
    if (error) {
        console.error('Error del servidor:', error.message);
        process.exitCode = 1;
    }
    await db.end();
}

iniciarServidor();
