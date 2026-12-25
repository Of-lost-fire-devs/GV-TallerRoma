const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const db = require('./database');

exports.inicializar = async () => {
    const { rows:[{ lista }] } = await db.query("SELECT to_regclass('public.suscripciones_vigencia') IS NOT NULL AS lista");
    const { rows:[{ compatible }] } = await db.query(
        "SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.suscripciones') AND tgname='suscripcion_completar_cliente' AND NOT tgisinternal) AS compatible");
    if (lista && compatible) return;
    const c = await db.connect();
    try {
        const migracion = lista ? '011_suscripciones_compatibilidad.sql' : '010_suscripciones_mensuales.sql';
        await c.query(readFileSync(join(__dirname,'../../database/migrations',migracion),'utf8'));
    } catch (error) {
        await c.query('ROLLBACK');
        throw error;
    } finally { c.release(); }
};
