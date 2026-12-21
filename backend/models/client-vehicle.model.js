const db = require('../config/database');

const consulta = `
    SELECT vc.*, v.marca, v.modelo, v.tipo,
           c.nombre AS cliente
    FROM vehiculos_clientes vc
    JOIN vehiculos v ON v.id = vc.vehiculo_id
    JOIN clientes c ON c.id = vc.cliente_id
`;

const valores = datos => [
    datos.vehiculo_id, datos.anio, datos.patente,
    datos.numero_serie, datos.color, datos.kilometraje,
    datos.horas_uso, datos.observaciones
];

exports.listarPorCliente = async clienteId => {
    const { rows } = await db.query(`
        ${consulta}
        WHERE vc.cliente_id = $1
        ORDER BY vc.activo DESC, v.marca, v.modelo, vc.id
    `, [clienteId]);

    return rows;
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(`
        ${consulta}
        WHERE vc.id = $1
    `, [id]);

    return rows[0];
};

exports.crear = async (clienteId, datos) => {
    const { rows } = await db.query(`
        INSERT INTO vehiculos_clientes (
            cliente_id, vehiculo_id, anio, patente,
            numero_serie, color, kilometraje,
            horas_uso, observaciones
        )
        SELECT c.id, $2, $3, $4, $5, $6, $7, $8, $9
        FROM clientes c
        WHERE c.id = $1 AND c.activo = TRUE
        RETURNING *
    `, [clienteId, ...valores(datos)]);

    return rows[0];
};

exports.actualizar = async (id, datos) => {
    const { rows } = await db.query(`
        UPDATE vehiculos_clientes SET
            vehiculo_id = $2,
            anio = $3,
            patente = $4,
            numero_serie = $5,
            color = $6,
            kilometraje = $7,
            horas_uso = CASE WHEN $10::boolean THEN $8 ELSE horas_uso END,
            observaciones = $9
        WHERE id = $1
        RETURNING *
    `, [id, ...valores(datos), datos.horas_uso !== undefined]);

    return rows[0];
};

exports.cambiarEstado = async (id, activo) => {
    const { rows } = await db.query(`
        UPDATE vehiculos_clientes
        SET activo = $2
        WHERE id = $1
        RETURNING *
    `, [id, activo]);

    return rows[0];
};