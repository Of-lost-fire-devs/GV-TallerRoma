const db = require('../config/database');
const { randomUUID } = require('node:crypto');
const V = require('../utils/validation');

const TZ = 'America/Argentina/Buenos_Aires';
const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });
const fecha = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' });

function estadoOrden(o) {
    if (o.estado === 'listo') return 'Listo';
    if (o.estado === 'esperando_repuestos') return 'Esperando repuestos';
    if (o.estado === 'en_proceso') return 'En proceso';
    if (o.recibido_en) return 'En taller';
    return o.estado === 'pendiente' ? 'Sin atender' : 'En proceso';
}

exports.resumen = async () => {
    const [{ rows: [datos] }, { rows: ordenes }, { rows: presupuestos }] = await Promise.all([
        db.query(`
            WITH dia AS (
                SELECT (now() AT TIME ZONE '${TZ}')::date AS fecha
            ), limites AS (
                SELECT to_char(fecha,'DD/MM/YY') AS fecha,
                    fecha::timestamp AT TIME ZONE '${TZ}' AS desde,
                    (fecha+1)::timestamp AT TIME ZONE '${TZ}' AS hasta
                FROM dia
            ), resumen AS (
            SELECT fecha,
                (SELECT COUNT(*) FROM ordenes_trabajo
                    WHERE estado='pendiente' AND recibido_en IS NULL) AS pendientes,
                (SELECT COUNT(*) FROM ordenes_trabajo
                    WHERE estado='pendiente' AND recibido_en IS NULL
                    AND creado_en>=desde AND creado_en<hasta) AS pendientes_hoy,
                (SELECT COUNT(*) FROM ordenes_trabajo
                    WHERE recibido_en IS NOT NULL AND estado IN
                      ('pendiente','diagnostico','en_proceso','esperando_repuestos')) AS en_taller,
                (SELECT COUNT(*) FROM asistencias
                    WHERE creado_en>=desde AND creado_en<hasta
                    AND estado IN ('pendiente','en_camino','en_servicio')) AS asistencias,
                (SELECT COUNT(*) FROM ordenes_trabajo WHERE estado='listo') AS listos,
                (SELECT COALESCE(SUM(monto),0) FROM pagos
                    WHERE creado_en>=desde AND creado_en<hasta AND anulado_en IS NULL) AS facturado,
                (SELECT COALESCE(SUM(monto),0) FROM caja_retiros
                    WHERE creado_en>=desde AND creado_en<hasta) AS gastos,
                (SELECT COALESCE(jsonb_agg(jsonb_build_object('concepto',r.concepto,'monto',r.monto::text)
                    ORDER BY r.creado_en DESC,r.id DESC),'[]'::jsonb)
                 FROM (SELECT id,concepto,monto,creado_en FROM caja_retiros
                    WHERE creado_en>=desde AND creado_en<hasta
                    ORDER BY creado_en DESC,id DESC LIMIT 20) r) AS retiros
            FROM limites
            ) SELECT *,facturado-gastos AS total FROM resumen
        `),
        db.query(`
            SELECT o.id,c.nombre AS cliente,CONCAT_WS(' ',v.marca,v.modelo) AS vehiculo,
                o.estado,o.recibido_en,o.creado_en
            FROM ordenes_trabajo o JOIN vehiculos_clientes vc ON vc.id=o.vehiculo_cliente_id
            JOIN clientes c ON c.id=vc.cliente_id JOIN vehiculos v ON v.id=vc.vehiculo_id
            WHERE o.estado NOT IN ('entregado','cancelado')
            ORDER BY o.creado_en DESC,o.id DESC LIMIT 10
        `),
        db.query(`
            SELECT p.id,p.creado_en,COALESCE(c.nombre,u.nombre,p.nombre_invitado) AS cliente,
                CASE WHEN p.visto_en IS NOT NULL OR e.codigo='en_revision'
                    THEN 'Revisado' ELSE 'Sin revisión' END AS estado
            FROM presupuestos p JOIN estados_presupuesto e ON e.id=p.estado_id
            LEFT JOIN clientes c ON c.id=p.cliente_id LEFT JOIN usuarios u ON u.id=p.usuario_id
            WHERE (p.usuario_id IS NOT NULL OR p.nombre_invitado IS NOT NULL)
              AND e.codigo IN ('pendiente','en_revision')
              AND NOT EXISTS (SELECT 1 FROM respuestas r WHERE r.presupuesto_id=p.id)
            ORDER BY p.creado_en DESC,p.id DESC LIMIT 10
        `)
    ]);
    const tarjetas = [
        ['Trabajos pendientes', datos.pendientes, '📋', 'naranja', `${datos.pendientes_hoy} de hoy · ${Number(datos.pendientes)-Number(datos.pendientes_hoy)} anteriores`, '/admin/ordenes'],
        ['En taller', datos.en_taller, '🔧', 'amarillo', 'Vehículos recibidos, aún sin terminar', '/admin/ordenes'],
        ['Asistencia vial', datos.asistencias, '🚚', 'azul', 'Solicitudes de hoy todavía activas', '/admin/asistencias'],
        ['Listos para entregar', datos.listos, '✓', 'verde', 'Terminados y todavía no entregados', '/admin/ordenes?estado=listo']
    ].map(([titulo, valor, icono, color, descripcion, url]) => ({ titulo, valor, icono, color, descripcion, url }));
    return {
        tarjetas, presupuestos, ordenes: ordenes.map(o => ({ ...o, etiqueta: estadoOrden(o) })),
        caja: datos,
        moneda: v => moneda.format(Number(v)), fecha: v => fecha.format(new Date(v)),
        operacion: randomUUID()
    };
};

exports.retirar = async (body, usuario) => {
    if (usuario?.rol !== 'admin') V.error('Acceso no autorizado.', 403);
    const concepto = V.texto(body.concepto,'Concepto',150);
    const texto = String(body.monto ?? '').trim();
    const monto = V.precio(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(texto) ? texto.replaceAll('.','') : texto);
    if (Number(monto) <= 0) V.error('El retiro debe ser mayor a cero.');
    const operacion = V.texto(body.operacion,'Operación',36);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operacion))
        V.error('Actualizá la página y volvé a intentar.');
    const { rowCount } = await db.query(`INSERT INTO caja_retiros(usuario_id,monto,concepto,operacion_id)
        VALUES ($1,$2,$3,$4) ON CONFLICT (operacion_id) DO UPDATE SET operacion_id=EXCLUDED.operacion_id
        WHERE caja_retiros.usuario_id=EXCLUDED.usuario_id AND caja_retiros.monto=EXCLUDED.monto
            AND caja_retiros.concepto=EXCLUDED.concepto RETURNING id`,[usuario.id,monto,concepto,operacion]);
    if (!rowCount) V.error('La operación ya se usó. Volvé a registrar el retiro desde el panel.',409);
};
