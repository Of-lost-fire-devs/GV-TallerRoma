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
        SELECT id, password_hash
        FROM usuarios
        WHERE activo = TRUE
        AND (LOWER(usuario) = LOWER($1) OR LOWER(email) = LOWER($1))
    `, [identificador]);

    return rows[0];
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(`
        SELECT id, nombre, usuario, email, telefono, rol
        FROM usuarios
        WHERE id = $1 AND activo = TRUE
    `, [id]);

    return rows[0];
};