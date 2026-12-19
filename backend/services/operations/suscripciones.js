const V = require('../../utils/validation');
const { selectVehiculo, filas, uno, existe, limite, seleccion, opc, fecha, transaccion, vehiculoActivo } = require("./queries");

const datosPlan = d => [V.texto(d.nombre,'Nombre',100),opc(d.descripcion,'Descripción',2000),
    V.precio(d.precio_mensual),d.cobertura_km ? V.entero(d.cobertura_km,'Cobertura en km',0) : null,
    opc(d.beneficios,'Beneficios',4000)];
exports.planes = async () => ({ planes: await filas('SELECT * FROM planes ORDER BY activo DESC,nombre') });
exports.crearPlan = d => uno('INSERT INTO planes(nombre,descripcion,precio_mensual,cobertura_km,beneficios) VALUES($1,$2,$3,$4,$5) RETURNING id', datosPlan(d));
exports.editarPlan = async (d,id) => existe(await uno(`UPDATE planes SET nombre=$1,descripcion=$2,
    precio_mensual=$3,cobertura_km=$4,beneficios=$5,activo=$6 WHERE id=$7 RETURNING id`,
    [...datosPlan(d),V.booleano(d.activo),V.id(id)]), 'Plan no encontrado.');

const vigencia = "estado='activa' AND fecha_inicio <= (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AND fecha_vencimiento >= (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date";
exports.suscripciones = async () => ({
    vehiculos: await filas(`${selectVehiculo} WHERE vc.activo AND c.activo ORDER BY c.nombre,vc.id`),
    planes: await filas('SELECT id,nombre,precio_mensual FROM planes WHERE activo ORDER BY nombre'),
    suscripciones: await filas(`SELECT s.*,s.fecha_inicio::text AS inicio_iso,s.fecha_vencimiento::text AS fin_iso,p.nombre AS plan,v.etiqueta AS vehiculo,
        CASE WHEN s.estado='activa' AND s.fecha_vencimiento < (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date THEN 'vencida'
             WHEN s.estado='activa' AND s.fecha_inicio > (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date THEN 'programada'
             ELSE s.estado END AS estado_visible
        FROM suscripciones s JOIN planes p ON p.id=s.plan_id
        JOIN (${selectVehiculo}) v ON v.id=s.vehiculo_cliente_id ORDER BY s.id DESC${limite}`)
});
exports.crearSuscripcion = d => transaccion(async c => {
    const vehiculo = V.id(d.vehiculo_cliente_id,'Vehículo'), plan = V.id(d.plan_id,'Plan');
    const inicio = fecha(d.fecha_inicio,'Fecha de inicio'), fin = fecha(d.fecha_vencimiento,'Fecha de vencimiento');
    if (fin < inicio) V.error('El vencimiento no puede ser anterior al inicio.');
    await vehiculoActivo(c,vehiculo);
    const p = existe(await uno('SELECT precio_mensual,activo FROM planes WHERE id=$1 FOR SHARE',[plan],c),'Plan no encontrado.');
    if (!p.activo) V.error('El plan está desactivado.',409);
    return uno(`INSERT INTO suscripciones(vehiculo_cliente_id,plan_id,precio_mensual,fecha_inicio,fecha_vencimiento)
        VALUES($1,$2,$3,$4,$5) RETURNING id`,[vehiculo,plan,p.precio_mensual,inicio,fin],c);
});
exports.estadoSuscripcion = (d,id) => transaccion(async c => {
    id=V.id(id);
    const nuevo = seleccion(d.estado,['activa','cancelada'],'Estado');
    const s = existe(await uno('SELECT vehiculo_cliente_id FROM suscripciones WHERE id=$1',[id],c),'Suscripción no encontrada.');
    if (nuevo === 'activa') await vehiculoActivo(c,s.vehiculo_cliente_id);
    const actual = existe(await uno("SELECT estado,fecha_vencimiento < (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS vencida FROM suscripciones WHERE id=$1 FOR UPDATE",[id],c),'Suscripción no encontrada.');
    if (nuevo==='activa' && actual.estado!=='pendiente' ||
        nuevo==='cancelada' && !['pendiente','activa'].includes(actual.estado))
        V.error('Cambio de estado no permitido.',409);
    if (nuevo==='activa') {
        if (actual.vencida) V.error('El período de vigencia ya terminó.',409);
        const conflicto = await uno(`SELECT s2.id FROM suscripciones s1 JOIN suscripciones s2
            ON s2.vehiculo_cliente_id=s1.vehiculo_cliente_id AND s2.id<>s1.id
            WHERE s1.id=$1 AND s2.estado='activa'
            AND s2.fecha_inicio<=s1.fecha_vencimiento AND s2.fecha_vencimiento>=s1.fecha_inicio`,[id],c);
        if (conflicto) V.error('El vehículo ya tiene una suscripción activa que se superpone.',409);
    }
    return uno('UPDATE suscripciones SET estado=$2 WHERE id=$1 RETURNING id',[id,nuevo],c);
});

exports.vigencia = vigencia;
