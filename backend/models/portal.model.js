const db = require('../config/database');
const V = require('../utils/validation');

async function filas(sql, params) { return (await db.query(sql, params)).rows; }
async function uno(sql, params) { return (await filas(sql, params))[0]; }

const equipos = ` FROM vehiculos_clientes vc JOIN vehiculos v ON v.id=vc.vehiculo_id`;
const rotulo = `concat_ws(' ',v.marca,v.modelo) AS equipo,vc.patente,vc.numero_serie`;
const ordenes = `SELECT o.id,o.estado,o.tipo,o.progreso,o.fecha_estimada::text AS fecha_estimada,o.actualizado_en,
    o.creado_en,o.fecha_finalizacion,${rotulo} ${equipos} JOIN ordenes_trabajo o ON o.vehiculo_cliente_id=vc.id`;
const presupuestos = `SELECT p.id,p.orden_id,p.creado_en,CASE WHEN NOT coalesce(r.visible_cliente,FALSE)
    AND e.codigo NOT IN ('pendiente','en_revision','cancelado') THEN 'en_revision' ELSE e.codigo END AS estado,
    r.mensaje AS respuesta,r.decision
    FROM presupuestos p JOIN estados_presupuesto e ON e.id=p.estado_id
    LEFT JOIN respuestas r ON r.presupuesto_id=p.id AND r.visible_cliente
    WHERE p.cliente_id=$1 AND (p.usuario_id=$2 OR r.id IS NOT NULL)`;

exports.resumen = async ({ cliente_id, id }, pagina) => {
    const [maquinas, trabajos, cotizaciones] = await Promise.all([
        filas(`SELECT ${rotulo},vc.anio ${equipos} WHERE vc.cliente_id=$1 AND vc.activo ORDER BY v.marca,v.modelo,vc.id LIMIT 26 OFFSET $2`,[cliente_id,pagina*25]),
        filas(ordenes+' WHERE vc.cliente_id=$1 ORDER BY o.id DESC LIMIT 26 OFFSET $2',[cliente_id,pagina*25]),
        filas(presupuestos+' ORDER BY p.id DESC LIMIT 26 OFFSET $3',[cliente_id,id,pagina*25])
    ]);
    return { maquinas, trabajos, cotizaciones };
};

exports.orden = async (id, cuenta) => {
    const trabajo = await uno(ordenes+' WHERE vc.cliente_id=$1 AND o.id=$2',[cuenta.cliente_id,V.id(id,'Orden')]);
    if (!trabajo) V.error('Orden no encontrada.',404);
    const notas = await filas(`SELECT mensaje,leida_en,creado_en FROM notas_cliente_orden
        WHERE orden_id=$1 AND usuario_id=$2 ORDER BY id DESC LIMIT 50`,[trabajo.id,cuenta.id]);
    return { trabajo, notas };
};

exports.nota = async (id, cuenta, datos) => {
    const mensaje = V.texto(datos.mensaje,'Información para el taller',2000);
    const { rowCount } = await db.query(`INSERT INTO notas_cliente_orden(orden_id,usuario_id,mensaje)
        SELECT o.id,$2,$3 FROM ordenes_trabajo o JOIN vehiculos_clientes vc ON vc.id=o.vehiculo_cliente_id
        WHERE o.id=$1 AND vc.cliente_id=$4 AND o.estado NOT IN ('listo','entregado','cancelado')
        FOR SHARE OF o,vc`,[V.id(id,'Orden'),cuenta.id,mensaje,cuenta.cliente_id]);
    if (!rowCount) V.error('Orden no encontrada o cerrada.',404);
};

exports.presupuesto = async (id, cuenta) => {
    const cotizacion = await uno(presupuestos+' AND p.id=$3',[cuenta.cliente_id,cuenta.id,V.id(id,'Presupuesto')]);
    if (!cotizacion) V.error('Presupuesto no encontrado.',404);
    const [items, total] = await Promise.all([
        filas(`SELECT p.nombre,p.codigo,d.cantidad,
            CASE WHEN $2 THEN d.cantidad_confirmada END AS cantidad_confirmada,
            CASE WHEN $2 THEN d.precio_confirmado END AS precio_confirmado,
            CASE WHEN $2 THEN d.cantidad_confirmada*d.precio_confirmado END AS subtotal
            FROM presupuesto_detalles d JOIN productos p ON p.id=d.producto_id
            WHERE d.presupuesto_id=$1 ORDER BY p.nombre`,[cotizacion.id,Boolean(cotizacion.respuesta && cotizacion.decision !== 'rechazado')]),
        cotizacion.respuesta && cotizacion.decision !== 'rechazado' ? uno(`SELECT sum(cantidad_confirmada*precio_confirmado) AS monto
            FROM presupuesto_detalles WHERE presupuesto_id=$1`,[cotizacion.id]) : null
    ]);
    return { cotizacion, items, total:total?.monto };
};

exports.ordenesParaPresupuesto = ({ cliente_id }) => filas(ordenes+
    " WHERE vc.cliente_id=$1 AND vc.activo AND o.estado NOT IN ('entregado','cancelado') ORDER BY o.id DESC LIMIT 100",
    [cliente_id]);
exports.catalogo = () => filas('SELECT codigo,nombre FROM productos WHERE activo ORDER BY nombre,codigo');
exports.adminNotas = pagina => filas(`SELECT n.id,n.orden_id,n.mensaje,n.leida_en,n.creado_en,c.nombre
    FROM notas_cliente_orden n JOIN usuarios u ON u.id=n.usuario_id JOIN clientes c ON c.id=u.cliente_id
    ORDER BY n.id DESC LIMIT 26 OFFSET $1`,[pagina*25]);
exports.leer = async id => {
    const { rowCount } = await db.query('UPDATE notas_cliente_orden SET leida_en=COALESCE(leida_en,NOW()) WHERE id=$1',[V.id(id,'Nota')]);
    if (!rowCount) V.error('Nota no encontrada.',404);
};
