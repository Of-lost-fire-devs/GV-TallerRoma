const {randomInt,randomUUID,createHmac,timingSafeEqual} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const db = require('../config/database');
const cuentas = require('../models/portal-account.model');
const correo = require('./cuenta-correo.service');
const V = require('../utils/validation');

exports.disponible = () => process.env.ROMA_REGISTRO_AUTOMATICO === 'true' && correo.disponible();
exports.inicializar = async () => {
    if (!exports.disponible()) return;
    const {rows:[r]} = await db.query("SELECT to_regclass('public.registros_correo') AS registro, to_regclass('public.codigos_cuenta') AS cuenta");
    if (!r.cuenta) throw new Error('Aplicá primero la migración 007 de Taller Roma.');
    if (!r.registro) await db.query(readFileSync(join(__dirname,'../../database/migrations/009_registro_correo.sql'),'utf8'));
};
const firmar = (id,codigo) => createHmac('sha256',process.env.SESSION_SECRET)
    .update(`taller-roma/registro/v1:${id}:${codigo}`).digest('hex');
const disponible = (c,u,e) => c.query(`SELECT 1 FROM usuarios
    WHERE lower(usuario) IN ($1,$2) OR lower(email) IN ($1,$2) LIMIT 1`,[u,e]).then(r=>!r.rowCount);
const fallo = 'Código incorrecto, vencido o sin intentos. Podés pedir otro desde Crear cuenta.';

exports.emitir = async datos => {
    const {nombre,usuario,email,hash} = await cuentas.datosRegistro(datos);
    const id = randomUUID();
    const codigo = String(randomInt(1_000_000)).padStart(6,'0');
    await db.query('DELETE FROM registros_correo WHERE vence_en < NOW()');
    if (!await disponible(db,usuario,email)) return id;
    const {rowCount} = await db.query(`INSERT INTO registros_correo(email,solicitud,nombre,usuario,password_hash,firma)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(email) DO UPDATE
        SET solicitud=$2,nombre=$3,usuario=$4,password_hash=$5,firma=$6,intentos=0,
            creado_en=NOW(),vence_en=NOW()+INTERVAL '10 minutes'
        WHERE registros_correo.creado_en <= NOW()-INTERVAL '60 seconds'`,[email,id,nombre,usuario,hash,firmar(id,codigo)]);
    // Si hay un envío reciente, no reemplazar la solicitud del mismo navegador.
    if (!rowCount) return null;
    try { await correo.enviar(email,'registro',codigo); }
    catch {
        await db.query('DELETE FROM registros_correo WHERE solicitud=$1',[id]);
        V.error('No se pudo enviar el código en este momento. Intentá nuevamente.',503);
    }
    return id;
};

exports.confirmar = async (id,codigo) => {
    if (!id || typeof codigo!=='string' || !/^\d{6}$/.test(codigo)) V.error(fallo);
    const c = await db.connect();
    let verificado=false;
    try {
        await c.query('BEGIN');
        const {rows:[r]} = await c.query(`SELECT * FROM registros_correo
            WHERE solicitud=$1 AND vence_en>NOW() AND intentos<5 FOR UPDATE`,[id]);
        if (r && timingSafeEqual(Buffer.from(r.firma),Buffer.from(firmar(id,codigo)))) {
            if (!await disponible(c,r.usuario,r.email)) V.error('No se pudo activar la cuenta. Iniciá sesión o elegí otro usuario y correo.',409);
            // Se crea una ficha propia: jamás se vincula por coincidencia de correo.
            const {rows:[ficha]} = await c.query('INSERT INTO clientes(nombre,email) VALUES($1,$2) RETURNING id',[r.nombre,r.email]);
            await c.query(`INSERT INTO usuarios(nombre,usuario,email,password_hash,rol,cliente_id,email_verificado_en)
                VALUES($1,$2,$3,$4,'cliente',$5,NOW())`,[r.nombre,r.usuario,r.email,r.password_hash,ficha.id]);
            await c.query('DELETE FROM registros_correo WHERE solicitud=$1',[id]);
            verificado=true;
        } else if (r) await c.query('UPDATE registros_correo SET intentos=intentos+1 WHERE solicitud=$1',[id]);
        await c.query('COMMIT');
    } catch (error) {
        await c.query('ROLLBACK');
        if (error.code==='23505') V.error('No se pudo activar la cuenta. Iniciá sesión o elegí otro usuario y correo.',409);
        throw error;
    } finally { c.release(); }
    if (!verificado) V.error(fallo);
};
