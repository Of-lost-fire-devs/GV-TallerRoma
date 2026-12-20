const { randomInt, randomUUID, createHmac, timingSafeEqual } = require('node:crypto');
const bcrypt = require('bcrypt');
const db = require('../config/database');
const correo = require('./cuenta-correo.service');
const V = require('../utils/validation');

const activa = `u.activo AND (u.rol<>'cliente' OR EXISTS
    (SELECT 1 FROM clientes c WHERE c.id=u.cliente_id AND c.activo))`;
const fallo = 'El código no es válido, venció o agotó los intentos. Solicitá uno nuevo.';
const firma = (id,codigo) => createHmac('sha256',process.env.SESSION_SECRET)
    .update(`taller-roma/codigo-cuenta/v1:${id}:${codigo}`).digest('hex');
const disponible = (email,id,c=db) => c.query(`SELECT 1 FROM usuarios
    WHERE id<>$2 AND ($1=lower(email) OR $1=lower(usuario)) LIMIT 1`,[email,id])
    .then(r=>!r.rowCount);
const credenciales = async ({id,version_credenciales},actual) => {
    if (typeof actual!=='string' || !actual || Buffer.byteLength(actual)>72)
        V.error('Ingresá tu contraseña actual.');
    const {rows:[u]} = await db.query(`SELECT u.* FROM usuarios u
        WHERE u.id=$1 AND u.version_credenciales=$2 AND ${activa}`,[id,version_credenciales]);
    if (!u || !await bcrypt.compare(actual,u.password_hash)) V.error('La contraseña actual no coincide.');
    return u;
};

function validarClave(nueva,repetir) {
    if (typeof nueva!=='string' || nueva.length<12 || Buffer.byteLength(nueva)>72)
        V.error('Usá al menos 12 caracteres y hasta 72 bytes para la contraseña nueva.');
    if (nueva!==repetir) V.error('Las dos contraseñas no coinciden.');
}

exports.cambiarClave = async (usuario,{actual,nueva,repetir}) => {
    validarClave(nueva,repetir);
    const u=await credenciales(usuario,actual);
    if (actual===nueva) V.error('Elegí una contraseña distinta de la actual.');
    const {rowCount}=await db.query(`UPDATE usuarios u SET password_hash=$3,
        version_credenciales=version_credenciales+1,clave_temporal=FALSE
        WHERE u.id=$1 AND u.version_credenciales=$2 AND ${activa}`,
    [u.id,u.version_credenciales,await bcrypt.hash(nueva,12)]);
    if (!rowCount) V.error('La cuenta cambió. Volvé a iniciar sesión.',409);
};

async function emitir(u,tipo,email,solicitud) {
    const codigo=String(randomInt(1_000_000)).padStart(6,'0');
    const {rowCount}=await db.query(`INSERT INTO codigos_cuenta
        (usuario_id,tipo,solicitud,correo,firma,version)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (usuario_id,tipo) DO UPDATE SET solicitud=$3,correo=$4,firma=$5,
            version=$6,intentos=0,creado_en=NOW(),vence_en=NOW()+INTERVAL '10 minutes'
        WHERE codigos_cuenta.creado_en<=NOW()-INTERVAL '60 seconds'`,
    [u.id,tipo,solicitud,email,firma(solicitud,codigo),u.version_credenciales]);
    if (rowCount) {
        await correo.enviar(email,tipo,codigo);
        return true;
    }
    return false;
}

exports.solicitarCorreo = async (usuario,{actual,email}) => {
    email=typeof email==='string' ? email.trim().toLowerCase() : '';
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) || email.length>254)
        V.error('Ingresá un correo válido.');
    const u=await credenciales(usuario,actual);
    if (!await disponible(email,u.id)) V.error('Ese correo no está disponible.',409);
    if (!correo.disponible()) {
        if (email===u.email.toLowerCase()) V.error('Ese ya es tu correo actual.');
        try {
            const {rowCount}=await db.query(`UPDATE usuarios u SET email=$3,email_verificado_en=NULL,
                version_credenciales=version_credenciales+1
                WHERE u.id=$1 AND u.version_credenciales=$2 AND ${activa}`,[u.id,u.version_credenciales,email]);
            if (!rowCount) V.error('La cuenta cambió. Volvé a iniciar sesión.',409);
        } catch (error) {
            if (error.code==='23505') V.error('Ese correo no está disponible.',409);
            throw error;
        }
        return null;
    }
    const id=randomUUID();
    let emitido;
    try { emitido=await emitir(u,'correo',email,id); }
    catch {
        console.warn('Taller Roma: no se pudo enviar la confirmación de correo.');
        V.error('No pudimos enviar el código. Volvé a intentar en un minuto.',503);
    }
    if (!emitido) V.error('Esperá un minuto antes de solicitar otro código.',429);
    return id;
};

// La búsqueda y el envío se realizan fuera de la respuesta pública: no revelan si existe la cuenta.
exports.solicitarClave = async (identificador,solicitud) => {
    if (!correo.disponible() || typeof identificador!=='string' ||
        !(identificador=identificador.trim()) || identificador.length>254) return;
    try {
        const {rows}=await db.query(`SELECT u.id,lower(u.email) AS email,u.email_verificado_en,u.version_credenciales FROM usuarios u
            WHERE (lower(u.email)=lower($1) OR lower(u.usuario)=lower($1)) AND ${activa} LIMIT 2`,[identificador]);
        if (rows.length===1 && rows[0].email_verificado_en) await emitir(rows[0],'clave',rows[0].email,solicitud);
    } catch {
        console.warn('Taller Roma: no se pudo enviar un código de recuperación.');
    }
};

async function consumir(tipo,solicitud,codigo,usuario,nueva) {
    if (!solicitud || typeof codigo!=='string' || !/^\d{6}$/.test(codigo)) V.error(fallo);
    const c=await db.connect();
    let valido;
    try {
        await c.query('BEGIN');
        const {rows:[token]}=await c.query(`SELECT t.*,u.version_credenciales
            FROM codigos_cuenta t JOIN usuarios u ON u.id=t.usuario_id
            WHERE t.solicitud=$1 AND t.tipo=$2 AND t.vence_en>NOW() AND t.intentos<5
              AND t.version=u.version_credenciales AND ${activa}
              AND (t.tipo='correo' OR (u.email_verificado_en IS NOT NULL AND lower(u.email)=t.correo))
            FOR UPDATE OF u,t`,[solicitud,tipo]);
        if (token && (!usuario || usuario.id===token.usuario_id && usuario.version_credenciales===token.version)) {
            valido=timingSafeEqual(Buffer.from(token.firma),Buffer.from(firma(solicitud,codigo)));
            if (valido) {
                if (tipo==='correo') {
                    if (!await disponible(token.correo,token.usuario_id,c)) V.error('Ese correo ya no está disponible.',409);
                    await c.query(`UPDATE usuarios SET email=$2,email_verificado_en=NOW(),
                        version_credenciales=version_credenciales+1 WHERE id=$1`,[token.usuario_id,token.correo]);
                } else {
                    await c.query(`UPDATE usuarios SET password_hash=$2,clave_temporal=FALSE,
                        version_credenciales=version_credenciales+1 WHERE id=$1`,[token.usuario_id,await bcrypt.hash(nueva,12)]);
                }
                // El cambio de versión invalida cualquier otro código de esta cuenta.
                await c.query('UPDATE codigos_cuenta SET intentos=5 WHERE solicitud=$1',[solicitud]);
            } else await c.query('UPDATE codigos_cuenta SET intentos=intentos+1 WHERE solicitud=$1',[solicitud]);
        }
        await c.query('COMMIT');
    } catch (error) {
        await c.query('ROLLBACK');
        if (error.code==='23505') V.error('Ese correo ya no está disponible.',409);
        throw error;
    } finally { c.release(); }
    if (!valido) V.error(fallo);
}

exports.confirmarCorreo = (usuario,id,codigo) => consumir('correo',id,codigo,usuario);
exports.recuperar = (id,{codigo,nueva,repetir}) => {
    validarClave(nueva,repetir);
    return consumir('clave',id,codigo,null,nueva);
};
