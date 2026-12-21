const db = require('../config/database');

exports.crear = async ({ nombre, usuario, email, telefono, passwordHash }) => {
    const { rows } = await db.query(`
        INSERT INTO usuarios (nombre, usuario, email, telefono, password_hash)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, nombre, usuario, email, rol
    `, [nombre, usuario, email, telefono || null, passwordHash]);

    return rows[0];
};

exports.buscarCredenciales = async identificador => {
    const { rows } = await db.query(`
        SELECT id, password_hash, version_credenciales, rol, cliente_id
        FROM usuarios
        WHERE activo = TRUE
        AND (LOWER(usuario) = LOWER($1) OR LOWER(email) = LOWER($1))
        LIMIT 2
    `, [identificador]);

    return rows.length === 1 ? rows[0] : null;
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(`
        SELECT u.id,u.nombre,u.usuario,u.email,u.telefono,u.rol,u.cliente_id,u.clave_temporal,u.version_credenciales
        FROM usuarios u LEFT JOIN clientes c ON c.id=u.cliente_id
        WHERE u.id=$1 AND u.activo AND (u.rol <> 'cliente' OR c.activo)
    `, [id]);

    return rows[0];
};