const V = require('../../utils/validation');
const { selectVehiculo, filas, uno, existe, limite, seleccion, opc, idOpcional, transaccion, vehiculoActivo } = require("./queries");
const { vigencia } = require("./suscripciones");

const tiposAsistencia = ['grua','traslado','bateria','neumatico','cerrajeria','mecanica','otro'];
const pasosAsistencia = {
    pendiente: ['en_camino','cancelado'],
    en_camino: ['en_servicio','cancelado'],
    en_servicio: ['finalizado','cancelado']
};

const tecnicosActivos = () => filas("SELECT id,nombre AS etiqueta FROM usuarios WHERE rol='tecnico' AND activo ORDER BY nombre");
exports.asistencias = async () => ({
    tiposAsistencia, pasosAsistencia,
    clientes: await filas(`SELECT c.id,c.nombre,c.documento,u.usuario FROM clientes c
        LEFT JOIN usuarios u ON u.cliente_id=c.id AND u.rol='cliente' AND u.activo
        WHERE c.activo ORDER BY c.nombre,c.id`),
    vehiculos: await filas(`SELECT vc.id,vc.cliente_id,CONCAT_WS(' · ',CONCAT_WS(' ',v.marca,v.modelo),
        COALESCE(vc.patente,vc.numero_serie)) AS etiqueta FROM vehiculos_clientes vc
        JOIN vehiculos v ON v.id=vc.vehiculo_id JOIN clientes c ON c.id=vc.cliente_id
        WHERE vc.activo AND c.activo ORDER BY v.marca,v.modelo,vc.id`),
    tecnicos: await tecnicosActivos(),
    asistencias: await filas(`SELECT a.*,v.etiqueta AS vehiculo,u.nombre AS tecnico FROM asistencias a
        JOIN (${selectVehiculo}) v ON v.id=a.vehiculo_cliente_id
        LEFT JOIN usuarios u ON u.id=a.tecnico_id ORDER BY a.id DESC${limite}`)
});
exports.crearAsistencia = (d, usuario) => transaccion(async c => {
    const vehiculo = V.id(d.vehiculo_cliente_id,'Vehículo');
    const tecnico = idOpcional(d.tecnico_id,'Técnico');
    const tipo = seleccion(d.tipo,tiposAsistencia,'Tipo de asistencia');
    const ubicacion = V.texto(d.ubicacion,'Ubicación',250), destino = opc(d.destino,'Destino',250);
    const nota = opc(d.descripcion,'Descripción',2000), costo = V.precio(d.costo || 0);
    const distancia = d.distancia_km ? V.precio(d.distancia_km) : null;
    if (distancia != null && Number(distancia)>99999999.99) V.error('Distancia demasiado grande.');
    const cliente = idOpcional(d.cliente_id,'Cliente');
    const unidad = await vehiculoActivo(c,vehiculo);
    if (cliente !== null && unidad.cliente_id !== cliente)
        V.error('El vehículo no pertenece al cliente seleccionado.',409);
    if (tecnico && !await uno("SELECT id FROM usuarios WHERE id=$1 AND activo AND rol='tecnico' FOR SHARE",[tecnico],c))
        V.error('El técnico no está activo.',409);
    const sus = await uno(`SELECT s.id FROM suscripciones_vigencia s
        JOIN vehiculos_clientes vc ON vc.cliente_id=s.cliente_id AND vc.id=$1
        WHERE (s.vehiculo_cliente_id=$1 OR s.vehiculo_cliente_id IS NULL) AND ${vigencia}
        ORDER BY (s.vehiculo_cliente_id IS NOT NULL) DESC,s.id DESC LIMIT 1`,[vehiculo],c);
    const asistencia = await uno(`INSERT INTO asistencias(vehiculo_cliente_id,suscripcion_id,tecnico_id,creado_por,tipo,
        ubicacion,destino,distancia_km,descripcion,costo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [vehiculo,sus?.id??null,tecnico,usuario,tipo,ubicacion,destino,distancia,nota,costo],c);
    if (tecnico) await c.query('INSERT INTO notificaciones(usuario_id,titulo,mensaje) VALUES($1,$2,$3)',
        [tecnico,'Asistencia asignada',`Se te asignó la asistencia #${asistencia.id}.`]);
    return asistencia;
});
exports.estadoAsistencia = (d,id,tecnico=null) => transaccion(async c => {
    id=V.id(id);
    const a=existe(await uno('SELECT estado FROM asistencias WHERE id=$1 AND ($2::integer IS NULL OR tecnico_id=$2) FOR UPDATE',[id,tecnico],c),'Asistencia no encontrada.');
    if (tecnico && d.estado==='cancelado' || !pasosAsistencia[a.estado]?.includes(d.estado)) V.error('Cambio de estado no permitido.',409);
    return uno(`UPDATE asistencias SET estado=$2,fecha_finalizacion=CASE WHEN $2::varchar IN ('finalizado','cancelado')
        THEN now() ELSE NULL END WHERE id=$1 RETURNING id`,[id,d.estado],c);
});

exports.asignarAsistencia = (d,id) => transaccion(async c => {
    id=V.id(id);
    const tecnico=idOpcional(d.tecnico_id,'Técnico');
    const a=existe(await uno('SELECT estado,tecnico_id FROM asistencias WHERE id=$1 FOR UPDATE',[id],c),'Asistencia no encontrada.');
    if (!pasosAsistencia[a.estado]) V.error('La asistencia ya está cerrada.',409);
    if (tecnico && !await uno("SELECT id FROM usuarios WHERE id=$1 AND activo AND rol='tecnico' FOR SHARE",[tecnico],c))
        V.error('El técnico no está activo.',409);
    await c.query('UPDATE asistencias SET tecnico_id=$2 WHERE id=$1',[id,tecnico]);
    if (tecnico && tecnico!==a.tecnico_id) await c.query(
        'INSERT INTO notificaciones(usuario_id,titulo,mensaje) VALUES($1,$2,$3)',
        [tecnico,'Asistencia asignada',`Se te asignó la asistencia #${id}.`]);
});

exports.pasosAsistencia = pasosAsistencia;
