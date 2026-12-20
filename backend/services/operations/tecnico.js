const V = require('../../utils/validation');
const { filas, uno, existe, limite, opc, transaccion } = require("./queries");
const { pasosAsistencia } = require("./asistencias");
const { notificaciones } = require("./cuentas");

exports.panelTecnico = async usuario => ({
    ordenes: await filas(`SELECT o.id,o.estado,o.progreso,o.recibido_en,o.motivo,o.diagnostico,o.trabajo_realizado,
        CONCAT_WS(' ', v.marca,v.modelo) AS vehiculo, vc.patente
        FROM ordenes_trabajo o JOIN vehiculos_clientes vc ON vc.id=o.vehiculo_cliente_id
        JOIN vehiculos v ON v.id=vc.vehiculo_id WHERE o.tecnico_id=$1 ORDER BY o.id DESC${limite}`,[usuario]),
    asistencias: await filas(`SELECT id,tipo,estado,ubicacion,destino,descripcion
        FROM asistencias WHERE tecnico_id=$1 ORDER BY id DESC${limite}`,[usuario]),
    ...await notificaciones(usuario), pasosAsistencia
});
exports.avanceTecnico = (d,id,usuario) => transaccion(async c => {
    id=V.id(id);
    const progreso=V.entero(d.progreso,'Progreso',0,99);
    const diagnostico=opc(d.diagnostico,'Diagnóstico',5000), trabajo=opc(d.trabajo_realizado,'Trabajo realizado',5000);
    const o=existe(await uno('SELECT estado FROM ordenes_trabajo WHERE id=$1 AND tecnico_id=$2 FOR UPDATE',
        [id,usuario],c),'Orden asignada no encontrada.');
    if (['listo','entregado','cancelado'].includes(o.estado)) V.error('La orden está cerrada.',409);
    await c.query('UPDATE ordenes_trabajo SET progreso=$2,diagnostico=$3,trabajo_realizado=$4,actualizado_en=NOW() WHERE id=$1',
        [id,progreso,diagnostico,trabajo]);
    return uno(`INSERT INTO historial_ordenes(orden_id,usuario_id,estado_anterior,estado_nuevo,progreso,observaciones)
        VALUES($1,$2,$3,$3,$4,'Avance registrado por el técnico.') RETURNING id`,[id,usuario,o.estado,progreso],c);
});
