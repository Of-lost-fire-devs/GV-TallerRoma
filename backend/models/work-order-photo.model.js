const db = require('../config/database');

exports.listar = async ordenId => {
    const { rows } = await db.query(`
        SELECT f.id, f.orden_id, f.descripcion,
               f.creado_en, u.nombre AS usuario
        FROM fotos_ordenes f
        JOIN usuarios u ON u.id = f.usuario_id
        WHERE f.orden_id = $1
        ORDER BY f.creado_en DESC, f.id DESC
    `, [ordenId]);

    return rows;
};

exports.buscarPorId = async (ordenId, fotoId) => {
    const { rows } = await db.query(`
        SELECT *
        FROM fotos_ordenes
        WHERE orden_id = $1 AND id = $2
    `, [ordenId, fotoId]);

    return rows[0] || null;
};

exports.crear = async (ordenId, usuarioId, imagen, descripcion) => {
    const { rows } = await db.query(`
        INSERT INTO fotos_ordenes (
            orden_id, usuario_id, imagen, descripcion
        )
        SELECT id, $2, $3, $4
        FROM ordenes_trabajo
        WHERE id = $1
          AND estado NOT IN ('entregado', 'cancelado')
        RETURNING id, orden_id, descripcion, creado_en
    `, [ordenId, usuarioId, imagen, descripcion]);

    return rows[0] || null;
};