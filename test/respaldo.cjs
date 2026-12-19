const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Pool } = require('pg');

function ejecutar(programa, argumentos, env = process.env) {
    const salida = spawnSync(programa, argumentos, { env, encoding: 'utf8' });
    if (salida.error) throw salida.error;
    assert.equal(salida.status, 0, salida.stderr);
}

module.exports = async ({ db, host, port, user, database, password, almacenamiento }) => {
    const destino = Number(process.env.ROMA_TEST_RESTORE_PORT);
    assert.ok(Number.isInteger(destino) && destino >= 1 && destino <= 65535 && destino !== port,
        'Usá otro PostgreSQL descartable para probar la restauración.');
    const restaurada = new Pool({ host, port: destino, user, database, password });
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'roma-restauracion-'));
    const dump = path.join(tmp, 'taller_roma.dump'), imagenes = path.join(tmp, 'imagenes.tar.gz');
    const volumen = path.join(tmp, 'volumen');
    const conexion = puerto => ['-h', host, '-p', String(puerto), '-U', user, '-d', database];
    const env = { ...process.env, PGPASSWORD: password };
    try {
        const { rows:[{ vacia }] } = await restaurada.query(`SELECT NOT EXISTS (
            SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
        ) AS vacia`);
        assert.ok(vacia, 'No se restaura sobre bases ya usadas.');
        ejecutar('pg_dump', [...conexion(port), '-Fc', '-f', dump], env);
        ejecutar('tar', ['-C', almacenamiento, '-czf', imagenes, 'productos', 'reparaciones']);
        ejecutar('pg_restore', [...conexion(destino), '--no-owner', '--no-privileges', '--exit-on-error', dump], env);
        await fs.mkdir(volumen);
        ejecutar('tar', ['-xzf', imagenes, '-C', volumen]);
        for (const tabla of ['usuarios', 'ordenes_trabajo', 'presupuestos', 'pagos', 'movimientos_stock']) {
            const sql = `SELECT to_jsonb(t) AS dato FROM ${tabla} t ORDER BY id`;
            assert.deepEqual((await restaurada.query(sql)).rows, (await db.query(sql)).rows);
        }
        for (const carpeta of ['productos', 'reparaciones']) {
            const archivos = await fs.readdir(path.join(almacenamiento, carpeta));
            assert.ok(archivos.length, 'Faltó la foto de prueba en ' + carpeta);
            for (const f of archivos) {
                const ruta = path.join(carpeta, f);
                assert.deepEqual(await fs.readFile(path.join(volumen, ruta)), await fs.readFile(path.join(almacenamiento, ruta)));
            }
        }
        console.log('OK: respaldo y restauración aislada de PostgreSQL e imágenes, con datos y bytes verificados');
    } finally {
        await restaurada.end();
        await fs.rm(tmp, { recursive: true, force: true });
    }
};
