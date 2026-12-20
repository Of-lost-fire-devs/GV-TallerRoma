const db = require('../config/database');
const V = require('../utils/validation');

exports.registrar = async (id, usuario) => {
    id = V.id(id,'Orden');
    if (!['admin','tecnico'].includes(usuario?.rol)) V.error('Acceso no autorizado.',403);
    const { rows: [resultado] } = await db.query(`
        WITH elegible AS (
            SELECT id, estado, progreso, recibido_en FROM ordenes_trabajo
            WHERE id=$1 AND ($3='admin' OR tecnico_id=$2) FOR UPDATE
        ), recibida AS (
            UPDATE ordenes_trabajo o SET recibido_en=NOW(),recibido_por=$2,actualizado_en=NOW()
            FROM elegible e WHERE o.id=e.id AND e.recibido_en IS NULL
            AND e.estado NOT IN ('entregado','cancelado')
            RETURNING o.id,o.estado,o.progreso,o.recibido_en
        ), evento AS (
            INSERT INTO historial_ordenes(orden_id,usuario_id,estado_anterior,estado_nuevo,progreso,observaciones)
            SELECT id,$2,estado,estado,progreso,'Recepción física del vehículo registrada.' FROM recibida
        )
        SELECT e.id,e.estado,COALESCE(r.recibido_en,e.recibido_en) AS recibido_en
        FROM elegible e LEFT JOIN recibida r USING(id)
    `,[id,usuario.id,usuario.rol]);
    if (!resultado) V.error('Orden no encontrada.',404);
    if (!resultado.recibido_en) V.error('La orden ya está cerrada.',409);
    return resultado;
};
