const db = require('../config/database');
const V = require('../utils/validation');

const total = `SUM(
    CASE WHEN d.cantidad_confirmada IS NOT NULL AND d.precio_confirmado IS NOT NULL
         THEN d.cantidad_confirmada*d.precio_confirmado ELSE d.cantidad*d.precio_unitario END
)`;
const noRechazado = `NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.presupuesto_id=p.id AND r.decision='rechazado')`;

exports.opciones = async (vehiculo,orden) => {
    const {rows}=await db.query(`SELECT p.id, p.orden_id, p.creado_en, e.codigo AS estado,
        ${total} AS total, NULLIF(LEFT(p.observaciones,100),'') AS nota
        FROM vehiculos_clientes v
        JOIN presupuestos p ON p.cliente_id=v.cliente_id
        JOIN estados_presupuesto e ON e.id=p.estado_id
        JOIN presupuesto_detalles d ON d.presupuesto_id=p.id
        WHERE v.id=$1 AND (p.orden_id IS NULL OR p.orden_id=$2)
          AND ($2::int IS NULL OR EXISTS (SELECT 1 FROM ordenes_trabajo o WHERE o.id=$2 AND o.vehiculo_cliente_id=v.id))
          AND e.codigo<>'cancelado' AND ${noRechazado}
        GROUP BY p.id,e.codigo ORDER BY (p.orden_id IS NOT NULL) DESC,p.id DESC LIMIT 100`,[vehiculo,orden]);
    return rows;
};

exports.bloquear = async (c,id) => {
    if (!id) return null;
    const {rows:[p]}=await c.query(`SELECT p.id,p.cliente_id,p.orden_id,e.codigo AS estado
        FROM presupuestos p JOIN estados_presupuesto e ON e.id=p.estado_id
        WHERE p.id=$1 FOR UPDATE OF p`,[id]);
    if (!p || p.estado==='cancelado') V.error('El presupuesto ya no está disponible.',409);
    return p;
};

exports.validar = async (c,p,vehiculo,orden,datos) => {
    if (!p) return;
    const {rows:[result]}=await c.query(`SELECT ${total} AS total
        FROM presupuestos p JOIN vehiculos_clientes v ON v.cliente_id=p.cliente_id
        JOIN presupuesto_detalles d ON d.presupuesto_id=p.id
        WHERE p.id=$1 AND v.id=$2 AND ${noRechazado}`,[p.id,vehiculo]);
    if (result.total===null || (p.orden_id && p.orden_id!==orden))
        V.error('El presupuesto no corresponde al cliente o ya pertenece a otra orden.',409);
    const pesos = valor => Math.round(Number(valor)*100);
    if (pesos(result.total)+pesos(datos.mano_obra)!==pesos(datos.costo_estimado))
        V.error('Cambió el total del presupuesto. Volvé a seleccionarlo antes de guardar.',409);
};
exports.vincular = (c,p,orden) => c.query('UPDATE presupuestos SET orden_id=$2 WHERE id=$1',[p.id,orden]);
