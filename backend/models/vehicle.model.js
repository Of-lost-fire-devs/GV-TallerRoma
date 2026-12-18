const db = require('../config/database');

exports.listar = async () => {
    const { rows } = await db.query(`
        SELECT id, marca, modelo, tipo
        FROM vehiculos
        ORDER BY marca, modelo
    `);

    return rows;
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(`
        SELECT id, marca, modelo, tipo
        FROM vehiculos
        WHERE id = $1
    `, [id]);

    return rows[0];
};

exports.crear = async ({ marca, modelo, tipo }) => {
    const { rows } = await db.query(`
        INSERT INTO vehiculos (marca, modelo, tipo)
        VALUES ($1, $2, $3)
        RETURNING *
    `, [marca, modelo, tipo]);

    return rows[0];
};

exports.actualizar = async (id, { marca, modelo, tipo }) => {
    const { rows } = await db.query(`
        UPDATE vehiculos
        SET marca = $2,
            modelo = $3,
            tipo = $4
        WHERE id = $1
        RETURNING *
    `, [id, marca, modelo, tipo]);

    return rows[0];
};