const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const db = require('./database');

exports.inicializar = async () => {
    const { rows: [datos] } = await db.query(`
        SELECT to_regclass('public.productos') IS NOT NULL AS instalado,
            EXISTS (SELECT 1 FROM pg_attribute
                WHERE attrelid = to_regclass('public.productos') AND attname = 'visibilidad' AND NOT attisdropped) AS actualizado
    `);
    if (!datos.instalado) throw new Error('Falta inicializar el esquema de Taller Roma.');
    if (!datos.actualizado) {
        const conexion = await db.connect();
        try {
            await conexion.query(readFileSync(join(__dirname, '../../database/migrations/008_vidriera_publica.sql'), 'utf8'));
        } catch (error) {
            await conexion.query('ROLLBACK');
            throw error;
        } finally {
            conexion.release();
        }
    }
};
