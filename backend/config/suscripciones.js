const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const db = require('./database');

exports.inicializar = async () => {
    const { rows:[{ lista }] } = await db.query("SELECT to_regclass('public.suscripciones_vigencia') IS NOT NULL AS lista");
    if (lista) return;
    const c = await db.connect();
    try {
        await c.query(readFileSync(join(__dirname,'../../database/migrations/010_suscripciones_mensuales.sql'),'utf8'));
    } catch (error) {
        await c.query('ROLLBACK');
        throw error;
    } finally { c.release(); }
};
