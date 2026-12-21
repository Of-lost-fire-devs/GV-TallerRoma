const Estimacion = require('./order-estimate.model');
const db = require('../config/database');

// La recepción física y el inicio del trabajo son independientes.
const etapaOrden = `
    CASE
        WHEN o.estado IN ('listo','entregado','cancelado') THEN o.estado
        WHEN o.estado = 'en_proceso' OR (o.estado = 'esperando_repuestos' AND EXISTS (
            SELECT 1 FROM historial_ordenes h
            WHERE h.orden_id = o.id
              AND (h.estado_nuevo = 'en_proceso' OR h.estado_anterior = 'en_proceso')
        )) THEN 'en_proceso'
        WHEN o.recibido_en IS NOT NULL THEN 'en_taller'
        ELSE 'pendiente'
    END
`;

const consulta = `
    SELECT
        o.*,
        ${etapaOrden} AS etapa,
        c.nombre AS cliente,
        c.telefono AS cliente_telefono,
        v.marca,
        v.modelo,
        v.tipo AS tipo_vehiculo,
        vc.anio,
        vc.patente,
        vc.numero_serie,
        t.nombre AS tecnico,
        u.nombre AS responsable
    FROM ordenes_trabajo o
    JOIN vehiculos_clientes vc
        ON vc.id = o.vehiculo_cliente_id
    JOIN clientes c
        ON c.id = vc.cliente_id
    JOIN vehiculos v
        ON v.id = vc.vehiculo_id
    JOIN usuarios u
        ON u.id = o.creado_por
    LEFT JOIN usuarios t
        ON t.id = o.tecnico_id
`;

const transiciones = {
    pendiente: ['diagnostico', 'cancelado'],
    diagnostico: ['en_proceso', 'esperando_repuestos', 'cancelado'],
    en_proceso: ['esperando_repuestos', 'listo', 'cancelado'],
    esperando_repuestos: ['en_proceso', 'cancelado'],
    listo: ['entregado'],
    entregado: [],
    cancelado: []
};

function error(mensaje, status = 400) {
    throw Object.assign(new Error(mensaje), { status });
}

async function transaccion(operacion) {
    const conexion = await db.connect();

    try {
        await conexion.query('BEGIN');

        const resultado = await operacion(conexion);

        await conexion.query('COMMIT');

        return resultado;

    } catch (error) {
        await conexion.query('ROLLBACK');
        throw error;

    } finally {
        conexion.release();
    }
}

async function registrarHistorial(
    conexion, ordenId, usuarioId,
    anterior, nuevo, progreso, observaciones
) {
    await conexion.query(`
        INSERT INTO historial_ordenes (
            orden_id, usuario_id,
            estado_anterior, estado_nuevo,
            progreso, observaciones
        )
        VALUES ($1, $2, $3, $4, $5, $6)
    `, [
        ordenId, usuarioId,
        anterior, nuevo,
        progreso, observaciones
    ]);
}

async function bloquearOrden(conexion, id) {
    const { rows } = await conexion.query(`
        SELECT *
        FROM ordenes_trabajo
        WHERE id = $1
        FOR UPDATE
    `, [id]);

    if (!rows[0])
        error('La orden de trabajo no existe.', 404);

    return rows[0];
}

async function validarTecnico(conexion, id) {
    if (id == null) return;

    const { rows } = await conexion.query(`
        SELECT id
        FROM usuarios
        WHERE id = $1
          AND activo = TRUE
          AND rol IN ('admin', 'tecnico')
        FOR SHARE
    `, [id]);

    if (!rows[0])
        error('El técnico seleccionado no está disponible.');
}


// CONSULTAS

exports.listar = async ([desde,hasta] = [null,null]) => {
    const { zona } = require('../utils/fechas-locales');
    const { rows } = await db.query(`
        ${consulta}
        WHERE ($1::date IS NULL OR o.creado_en >= ($1::date::timestamp AT TIME ZONE $3))
          AND ($2::date IS NULL OR o.creado_en < (($2::date+1)::timestamp AT TIME ZONE $3))
        ORDER BY o.creado_en DESC, o.id DESC
    `, [desde,hasta,zona]);

    return rows;
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(`
        ${consulta}
        WHERE o.id = $1
    `, [id]);

    return rows[0] || null;
};

exports.historial = async id => {
    const { rows } = await db.query(`
        SELECT
            h.*,
            u.nombre AS usuario
        FROM historial_ordenes h
        JOIN usuarios u ON u.id = h.usuario_id
        WHERE h.orden_id = $1
        ORDER BY h.creado_en DESC, h.id DESC
    `, [id]);

    return rows;
};

exports.estadisticas = async () => {
    const { rows } = await db.query(`
        WITH etapas AS (
            SELECT o.estado, ${etapaOrden} AS etapa FROM ordenes_trabajo o
        )
        SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE etapa = 'pendiente')::int AS pendientes,
            COUNT(*) FILTER (WHERE etapa = 'en_taller')::int AS en_taller,
            COUNT(*) FILTER (WHERE etapa = 'en_proceso')::int AS en_proceso,
            COUNT(*) FILTER (WHERE estado = 'esperando_repuestos')::int AS esperando_repuestos,
            COUNT(*) FILTER (WHERE etapa = 'listo')::int AS listos,
            COUNT(*) FILTER (WHERE etapa = 'entregado')::int AS entregados,
            COUNT(*) FILTER (WHERE etapa = 'cancelado')::int AS cancelados
        FROM etapas
    `);

    return rows[0];
};


// OPCIONES DE REGISTRO

exports.listarVehiculos = async () => {
    const { rows } = await db.query(`
        SELECT
            vc.id,
            c.id AS cliente_id,
            c.nombre AS cliente,
            c.documento AS cliente_documento,
            v.marca,
            v.modelo,
            v.tipo,
            vc.anio,
            vc.patente,
            vc.numero_serie
        FROM vehiculos_clientes vc
        JOIN clientes c ON c.id = vc.cliente_id
        JOIN vehiculos v ON v.id = vc.vehiculo_id
        WHERE vc.activo = TRUE
          AND c.activo = TRUE
        ORDER BY c.nombre, v.marca, v.modelo, vc.id
    `);

    return rows;
};

exports.listarTecnicos = async () => {
    const { rows } = await db.query(`
        SELECT id, nombre, rol
        FROM usuarios
        WHERE activo = TRUE
          AND rol IN ('admin', 'tecnico')
        ORDER BY nombre, id
    `);

    return rows;
};


// REGISTRO DE ORDENES

exports.crear = (datos, usuarioId) =>
    transaccion(async conexion => {

        const presupuesto = await Estimacion.bloquear(conexion,datos.presupuesto_id);
        const { rows: vehiculos } = await conexion.query(`
            SELECT vc.id
            FROM vehiculos_clientes vc
            JOIN clientes c ON c.id = vc.cliente_id
            WHERE vc.id = $1
              AND vc.activo = TRUE
              AND c.activo = TRUE
            FOR SHARE OF vc, c
        `, [datos.vehiculo_cliente_id]);

        if (!vehiculos[0])
            error('El vehículo o su cliente no está activo.');

        await Estimacion.validar(conexion,presupuesto,datos.vehiculo_cliente_id,null,datos);
        await validarTecnico(conexion, datos.tecnico_id);

        const { rows } = await conexion.query(`
            INSERT INTO ordenes_trabajo (
                vehiculo_cliente_id,
                tecnico_id,
                creado_por,
                tipo,
                motivo,
                fecha_estimada,
                mano_obra,
                costo_estimado
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *
        `, [
            datos.vehiculo_cliente_id,
            datos.tecnico_id,
            usuarioId,
            datos.tipo,
            datos.motivo,
            datos.fecha_estimada,
            datos.mano_obra,
            datos.costo_estimado
        ]);

        const orden = rows[0];
        if (presupuesto) await Estimacion.vincular(conexion,presupuesto,orden.id);

        await registrarHistorial(
            conexion, orden.id, usuarioId,
            null, orden.estado, orden.progreso,
            presupuesto ? `Orden registrada con presupuesto #${presupuesto.id}.` : 'Orden de trabajo registrada.'
        );

        if (orden.tecnico_id) await notificarAsignacion(conexion, orden);
        return orden;
    });

async function notificarAsignacion(conexion, orden) {
    await conexion.query(
        'INSERT INTO notificaciones(usuario_id,orden_id,titulo,mensaje) VALUES($1,$2,$3,$4)',
        [orden.tecnico_id, orden.id, 'Orden asignada', `Se te asignó la orden TR-${orden.id}.`]
    );
}


// ACTUALIZACION DE REPARACIONES

exports.actualizar = (id, datos, usuarioId) =>
    transaccion(async conexion => {

        const presupuesto = await Estimacion.bloquear(conexion,datos.presupuesto_id);
        const anterior = await bloquearOrden(conexion, id);

        if (['listo', 'entregado', 'cancelado'].includes(anterior.estado))
            error('La orden ya no permite modificaciones.', 409);

        await Estimacion.validar(conexion,presupuesto,anterior.vehiculo_cliente_id,anterior.id,datos);
        await validarTecnico(conexion, datos.tecnico_id);

        const { rows } = await conexion.query(`
            UPDATE ordenes_trabajo
            SET
                tecnico_id = $2,
                tipo = $3,
                motivo = $4,
                diagnostico = $5,
                trabajo_realizado = $6,
                progreso = $7,
                mano_obra = $8,
                costo_estimado = $9,
                fecha_estimada = $10,
                actualizado_en = NOW()
            WHERE id = $1
            RETURNING *
        `, [
            id,
            datos.tecnico_id,
            datos.tipo,
            datos.motivo,
            datos.diagnostico,
            datos.trabajo_realizado,
            datos.progreso,
            datos.mano_obra,
            datos.costo_estimado,
            datos.fecha_estimada
        ]);

        const orden = rows[0];
        if (presupuesto) await Estimacion.vincular(conexion,presupuesto,orden.id);

        await registrarHistorial(
            conexion, id, usuarioId,
            anterior.estado, orden.estado,
            orden.progreso,
            presupuesto ? `Estimación actualizada con presupuesto #${presupuesto.id}.` : 'Información de reparación actualizada.'
        );

        if (orden.tecnico_id && orden.tecnico_id !== anterior.tecnico_id)
            await notificarAsignacion(conexion, orden);
        return orden;
    });


// CAMBIOS DE ESTADO

exports.cambiarEstado = (
    id, nuevoEstado, observaciones, usuarioId
) => transaccion(async conexion => {

    const anterior = await bloquearOrden(conexion, id);

    if (!transiciones[anterior.estado]?.includes(nuevoEstado))
        error('El cambio de estado no está permitido.', 409);

    if (nuevoEstado === 'cancelado' && !observaciones?.trim())
        error('Ingresá el motivo de cancelación.');

    if (
        nuevoEstado === 'listo' &&
        !anterior.trabajo_realizado?.trim()
    )
        error('Registrá el trabajo realizado antes de finalizar.');

    const progreso = ['listo', 'entregado'].includes(nuevoEstado)
        ? 100
        : anterior.progreso;

    const { rows } = await conexion.query(`
        UPDATE ordenes_trabajo
        SET
            estado = $2,
            progreso = $3,
            fecha_finalizacion = CASE
                WHEN $2::varchar = 'listo' THEN NOW()
                ELSE fecha_finalizacion
            END,
            actualizado_en = NOW()
        WHERE id = $1
        RETURNING *
    `, [id, nuevoEstado, progreso]);

    await registrarHistorial(
        conexion, id, usuarioId,
        anterior.estado, nuevoEstado,
        progreso, observaciones
    );

    return rows[0];
});