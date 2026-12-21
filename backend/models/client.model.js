const db = require('../config/database');

const campos = `
    id, tipo, nombre, documento, contacto,
    telefono, email, direccion, observaciones,
    activo, creado_en
`;

exports.listar = async () => {
    const { rows } = await db.query(`
        SELECT c.*, (
            SELECT COUNT(*)::integer
            FROM vehiculos_clientes vc
            WHERE vc.cliente_id = c.id AND vc.activo = TRUE
        ) AS total_vehiculos
        FROM clientes c
        ORDER BY c.activo DESC, LOWER(c.nombre), c.id
    `);

    return rows;
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(`
        SELECT ${campos}
        FROM clientes
        WHERE id = $1
    `, [id]);

    return rows[0];
};

exports.crear = async datos => {
    const { rows } = await db.query(`
        INSERT INTO clientes (
            tipo, nombre, documento, contacto,
            telefono, email, direccion, observaciones
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING ${campos}
    `, [
        datos.tipo, datos.nombre, datos.documento,
        datos.contacto, datos.telefono, datos.email,
        datos.direccion, datos.observaciones
    ]);

    return rows[0];
};

exports.actualizar = async (id, datos) => {
    const { rows } = await db.query(`
        UPDATE clientes SET
            tipo = $2,
            nombre = $3,
            documento = $4,
            contacto = CASE WHEN $10::boolean THEN $5 ELSE contacto END,
            telefono = $6,
            email = $7,
            direccion = $8,
            observaciones = $9
        WHERE id = $1
        RETURNING ${campos}
    `, [
        id, datos.tipo, datos.nombre, datos.documento,
        datos.contacto, datos.telefono, datos.email,
        datos.direccion, datos.observaciones, datos.contacto !== undefined
    ]);

    return rows[0];
};

exports.cambiarEstado = async (id, activo) => {
    const { rows } = await db.query(`
        WITH ficha AS (
            UPDATE clientes SET activo=$2 WHERE id=$1 RETURNING ${campos}
        ), revocacion AS (
            UPDATE usuarios u SET version_credenciales=version_credenciales+1
            FROM ficha WHERE u.cliente_id=ficha.id AND NOT ficha.activo
        )
        SELECT * FROM ficha
    `, [id, activo]);

    return rows[0];
};

exports.estadisticas = async () => {
    const { rows } = await db.query(`
        SELECT
            COUNT(*)::integer AS total,
            COUNT(*) FILTER (
                WHERE activo
            )::integer AS activos,
            COUNT(*) FILTER (
                WHERE activo AND tipo = 'particular'
            )::integer AS particulares,
            COUNT(*) FILTER (
                WHERE activo AND tipo = 'empresa'
            )::integer AS empresas
        FROM clientes
    `);

    return rows[0];
};
