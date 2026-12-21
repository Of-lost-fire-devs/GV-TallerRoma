const db = require('../config/database');
const bcrypt = require('bcrypt');
const V = require('../utils/validation');

function nuevaClave(clave) {
    if (typeof clave !== 'string' || clave.length < 12 || Buffer.byteLength(clave) > 72)
        V.error('La contraseña debe tener al menos 12 caracteres y hasta 72 bytes.');
    return bcrypt.hash(clave, 12);
}

function identificar(datos) {
    const usuario = V.texto(datos.usuario, 'Usuario', 50).toLowerCase();
    const email = V.texto(datos.email, 'Correo', 254).toLowerCase();
    if (!/^[a-z0-9_.-]{3,50}$/.test(usuario)) V.error('Usá entre 3 y 50 letras sin acentos, números, punto, guion o guion bajo.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) V.error('Ingresá un correo válido.');
    return { usuario, email };
}

exports.datosRegistro = async datos => {
    const {usuario,email}=identificar(datos);
    const nombre=V.texto(datos.nombre,'Nombre',100);
    if (datos.password!==datos.repetir) V.error('Las contraseñas no coinciden.');
    return {nombre,usuario,email,hash:await nuevaClave(datos.password)};
};

exports.solicitar = async datos => {
    const {nombre,usuario,email,hash}=await exports.datosRegistro(datos);
    await db.query(`INSERT INTO usuarios (nombre,usuario,email,password_hash,rol)
        SELECT $1::varchar,$2::varchar,$3::varchar,$4,'cliente' WHERE NOT EXISTS (
            SELECT 1 FROM usuarios u WHERE lower(u.usuario) IN ($2,$3) OR lower(u.email) IN ($2,$3)
        ) ON CONFLICT DO NOTHING`,[nombre,usuario,email,hash]);
};

exports.aprobar = async (id,datos) => {
    id=V.id(id,'Cuenta');
    if (datos.confirmar!=='true') V.error('Confirmá que verificaste la identidad y el usuario exacto.');
    const existente=datos.cliente_id==='nuevo' ? null : V.id(datos.cliente_id,'Ficha');
    const c=await db.connect();
    try {
        await c.query('BEGIN');
        const {rows:[cuenta]}=await c.query(`SELECT nombre,email FROM usuarios
            WHERE id=$1 AND rol='cliente' AND activo AND cliente_id IS NULL FOR UPDATE`,[id]);
        if (!cuenta) V.error('La solicitud ya no está pendiente.',409);
        let ficha;
        if (existente) {
            ({rows:[ficha]}=await c.query(`SELECT c.id FROM clientes c
                WHERE c.id=$1 AND c.activo AND NOT EXISTS (SELECT 1 FROM usuarios WHERE cliente_id=c.id)
                FOR UPDATE OF c`,[existente]));
            if (!ficha) V.error('La ficha está inactiva o ya tiene acceso.',409);
        } else {
            ({rows:[ficha]}=await c.query(`INSERT INTO clientes(nombre,email) VALUES($1,$2)
                RETURNING id`,[cuenta.nombre,cuenta.email]));
        }
        await c.query(`UPDATE usuarios SET cliente_id=$2,version_credenciales=version_credenciales+1
            WHERE id=$1`,[id,ficha.id]);
        await c.query('COMMIT');
    } catch(error) {
        await c.query('ROLLBACK');
        throw error;
    } finally { c.release(); }
};

exports.descartar = async (id,datos) => {
    if (datos.confirmar!=='true') V.error('Confirmá que querés descartar la solicitud.');
    const {rowCount}=await db.query(`DELETE FROM usuarios
        WHERE id=$1 AND rol='cliente' AND activo AND cliente_id IS NULL`,[V.id(id,'Cuenta')]);
    if (!rowCount) V.error('La solicitud ya no está pendiente.',409);
};

exports.listar = async () => {
    const [sinCuenta, cuentas, solicitudes] = await Promise.all([
        db.query(`SELECT c.id,c.nombre,c.documento,c.email FROM clientes c
            WHERE c.activo AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.cliente_id=c.id)
            ORDER BY c.nombre,c.id`),
        db.query(`SELECT u.id,u.usuario,u.email,u.activo,u.clave_temporal,c.nombre,c.documento,c.activo AS cliente_activo
            FROM usuarios u JOIN clientes c ON c.id=u.cliente_id WHERE u.rol='cliente'
            ORDER BY c.nombre,c.id`),
        db.query(`SELECT id,nombre,usuario,email FROM usuarios WHERE rol='cliente' AND activo AND cliente_id IS NULL
            ORDER BY creado_en,id`)
    ]);
    return { disponibles: sinCuenta.rows, cuentas: cuentas.rows, solicitudes: solicitudes.rows };
};

exports.crear = async datos => {
    const id = V.id(datos.cliente_id, 'Cliente');
    const {usuario,email}=identificar(datos);
    const hash = await nuevaClave(datos.password);
    const { rowCount } = await db.query(`
        INSERT INTO usuarios (nombre,usuario,email,password_hash,rol,cliente_id,clave_temporal)
        SELECT LEFT(c.nombre,100),$2::varchar,$3::varchar,$4,'cliente',c.id,TRUE FROM clientes c WHERE c.id=$1 AND c.activo
          AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE lower(u.usuario)=$3::varchar OR lower(u.email)=$2::varchar)
        FOR SHARE OF c`, [id,usuario,email,hash]);
    if (!rowCount) V.error('El cliente está inactivo, no existe o las credenciales están en uso.', 409);
};

exports.estado = async (id, datos) => {
    const { rowCount } = await db.query(`UPDATE usuarios u
        SET activo=$2, version_credenciales=version_credenciales+1
        FROM clientes c WHERE u.id=$1 AND u.rol='cliente' AND u.cliente_id=c.id AND (NOT $2 OR c.activo)`,
    [V.id(id,'Cuenta'),V.booleano(datos.activo)]);
    if (!rowCount) V.error('La cuenta no existe o la ficha del cliente está inactiva.',404);
};

exports.restablecer = async (id, datos) => {
    const { rowCount } = await db.query(`UPDATE usuarios
        SET password_hash=$2, clave_temporal=TRUE, version_credenciales=version_credenciales+1
        WHERE id=$1 AND rol='cliente' AND cliente_id IS NOT NULL`,[V.id(id,'Cuenta'),await nuevaClave(datos.password)]);
    if (!rowCount) V.error('Cuenta no encontrada.',404);
};

exports.cambiar = async ({ id, version_credenciales }, datos) => {
    const actual = datos.actual, clave = datos.password;
    if (typeof actual !== 'string' || Buffer.byteLength(actual) > 72) V.error('La contraseña actual no es válida.');
    if (actual === clave) V.error('La contraseña nueva debe ser distinta de la actual.');
    const { rows:[cuenta] } = await db.query(`SELECT password_hash FROM usuarios
        WHERE id=$1 AND rol='cliente' AND activo AND version_credenciales=$2`,[id,version_credenciales]);
    if (!cuenta || !await bcrypt.compare(actual,cuenta.password_hash)) V.error('La contraseña actual no coincide.');
    const hash = await nuevaClave(clave);
    const { rowCount } = await db.query(`UPDATE usuarios
        SET password_hash=$3, clave_temporal=FALSE, version_credenciales=version_credenciales+1
        WHERE id=$1 AND activo AND rol='cliente' AND version_credenciales=$2`,[id,version_credenciales,hash]);
    if (!rowCount) V.error('La cuenta cambió. Volvé a iniciar sesión.',409);
};
