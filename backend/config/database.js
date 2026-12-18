const path = require('path');
const { Pool } = require('pg');

require('dotenv').config({
    path: path.resolve(__dirname, '../../.env')
});

const { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = process.env;

if (DB_NAME !== 'taller_roma' || DB_USER !== 'taller_roma_app')
    throw new Error('Configuracion de base de datos no autorizada para Taller Roma');

if (!DB_HOST || !DB_PORT || !DB_PASSWORD)
    throw new Error('Configuracion de PostgreSQL incompleta');

const pool = new Pool({
    host: DB_HOST,
    port: Number(DB_PORT),
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
    connectionTimeoutMillis: 5000
});

pool.on('error', error => {
    console.error('Error de PostgreSQL:', error.message);
});

module.exports = pool;