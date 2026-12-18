const db = require('../config/database');

exports.listar = async () => {
    const { rows } = await db.query(
        'SELECT id, nombre FROM categorias ORDER BY nombre'
    );
    return rows;
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(
        'SELECT id, nombre FROM categorias WHERE id = $1', [id]
    );
    return rows[0];
};

exports.crear = async nombre => {
    const { rows } = await db.query(
        'INSERT INTO categorias (nombre) VALUES ($1) RETURNING *',
        [nombre]
    );
    return rows[0];
};

exports.actualizar = async (id, nombre) => {
    const { rows } = await db.query(
        'UPDATE categorias SET nombre = $2 WHERE id = $1 RETURNING *',
        [id, nombre]
    );
    return rows[0];
};