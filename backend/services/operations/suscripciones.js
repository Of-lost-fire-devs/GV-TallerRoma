const { randomUUID } = require('node:crypto');
const V = require('../../utils/validation');
const { selectVehiculo, filas, uno, existe, limite, seleccion, opc, idOpcional, fecha, transaccion, vehiculoActivo } = require('./queries');

const fechaLocal = "(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date";
const gracia = 7;
const datosPlan = d => [V.texto(d.nombre,'Nombre',100),opc(d.descripcion,'Descripción',2000),
    V.precio(d.precio_mensual),d.cobertura_km ? V.entero(d.cobertura_km,'Cobertura en km',0) : null,
    opc(d.beneficios,'Beneficios',4000)];
const visibilidad = d => [V.booleano(d.publicado ?? 'false'),V.entero(d.orden_publico ?? 0,'Orden en portada',0,9999)];
exports.planes = async () => ({ planes: await filas('SELECT * FROM planes ORDER BY activo DESC,orden_publico,nombre') });
exports.planesPublicos = () => filas(`SELECT id,nombre,descripcion,precio_mensual,cobertura_km,beneficios
    FROM planes WHERE activo AND publicado ORDER BY orden_publico,nombre,id`);
exports.planPublico = id => typeof id==='string' && /^\d{1,10}$/.test(id) && Number(id)<=2147483647
    ? uno('SELECT nombre FROM planes WHERE id=$1 AND activo AND publicado',[id]) : null;
exports.crearPlan = d => uno(`INSERT INTO planes(nombre,descripcion,precio_mensual,cobertura_km,beneficios,publicado,orden_publico)
    VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[...datosPlan(d),...visibilidad(d)]);
exports.editarPlan = async (d,id) => existe(await uno(`UPDATE planes SET nombre=$1,descripcion=$2,
    precio_mensual=$3,cobertura_km=$4,beneficios=$5,publicado=$6,orden_publico=$7,activo=$8 WHERE id=$9 RETURNING id`,
    [...datosPlan(d),...visibilidad(d),V.booleano(d.activo),V.id(id)]), 'Plan no encontrado.');

const finVigente = `CASE WHEN mensual THEN proximo_pago+${gracia} ELSE fecha_vencimiento END`;
exports.vigencia = `estado='activa' AND fecha_inicio<=hoy AND (${finVigente})>=hoy`;
const bloquearCliente = (c,id) => c.query('SELECT pg_advisory_xact_lock(17629,$1::int)',[id]);
const planActivo = async (c,id) => {
    const p=existe(await uno('SELECT nombre,precio_mensual,activo FROM planes WHERE id=$1 FOR SHARE',[id],c),'Plan no encontrado.');
    if (!p.activo) V.error('El plan está desactivado.',409);
    return p;
};
async function sinSuperposicion(c, cliente, vehiculo, inicio, fin, id=null, plazo=0) {
    const conflicto=await uno(`SELECT id FROM suscripciones_vigencia
        WHERE cliente_id=$1 AND estado='activa' AND ($2::int IS NULL OR id<>$2)
        AND ($3::int IS NULL OR vehiculo_cliente_id IS NULL OR vehiculo_cliente_id=$3)
        AND ($5::date IS NULL OR fecha_inicio<=$5::date+$6::int) AND (${finVigente})>=$4
        LIMIT 1`,[cliente,id,vehiculo,inicio,fin,plazo],c);
    if(conflicto) V.error('Ya hay una suscripción activa o programada para este cliente o vehículo en ese período.',409);
}

const moneda = new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
exports.suscripciones = async () => {
    const [clientes,vehiculos,planes,suscripciones,{hoy}] = await Promise.all([
        filas('SELECT id,nombre,tipo,documento FROM clientes WHERE activo ORDER BY nombre,id'),
        filas(`SELECT v.id,v.etiqueta,vc.cliente_id FROM (${selectVehiculo}) v
            JOIN vehiculos_clientes vc ON vc.id=v.id WHERE v.activo ORDER BY v.etiqueta`),
        filas('SELECT id,nombre,precio_mensual FROM planes WHERE activo AND precio_mensual>0 ORDER BY nombre'),
        filas(`SELECT s.*,s.fecha_inicio::text AS inicio_iso,s.fecha_vencimiento::text AS fin_iso,
            s.proximo_pago::text AS proximo_iso,s.pagado_hasta::text AS pagado_iso,
            (s.proximo_pago-s.hoy) AS dias_cobro,(s.proximo_pago+${gracia}-s.hoy) AS dias_gracia,
            p.nombre AS plan, c.nombre AS cliente,c.tipo AS cliente_tipo,v.etiqueta AS vehiculo,
            CASE WHEN s.estado<>'activa' THEN s.estado
                WHEN s.fecha_inicio>s.hoy THEN 'programada'
                WHEN s.mensual AND s.hoy>s.proximo_pago+${gracia} THEN 'suspendida'
                WHEN s.mensual AND s.hoy>s.proximo_pago THEN 'gracia'
                WHEN NOT s.mensual AND s.fecha_vencimiento<s.hoy THEN 'vencida'
                ELSE s.estado END AS estado_visible
            FROM suscripciones_vigencia s JOIN planes p ON p.id=s.plan_id
            JOIN clientes c ON c.id=s.cliente_id LEFT JOIN (${selectVehiculo}) v ON v.id=s.vehiculo_cliente_id
            ORDER BY s.id DESC${limite}`),
        uno(`SELECT (${fechaLocal})::text AS hoy`)
    ]);
    return {clientes,vehiculos,planes,suscripciones:suscripciones.map(s=>({...s,operacion:randomUUID()})),
        hoy,moneda:n=>moneda.format(Number(n)),gracia};
};

// Compatibilidad con fichas de período fijo que ya existían en la instalación.
exports.crearSuscripcion = d => transaccion(async c => {
    const vehiculo=V.id(d.vehiculo_cliente_id,'Vehículo'), plan=V.id(d.plan_id,'Plan');
    const inicio=fecha(d.fecha_inicio,'Fecha de inicio'), fin=fecha(d.fecha_vencimiento,'Fecha de vencimiento');
    if (fin<inicio) V.error('El vencimiento no puede ser anterior al inicio.');
    await vehiculoActivo(c,vehiculo);
    const p=await planActivo(c,plan);
    return uno(`INSERT INTO suscripciones(cliente_id,vehiculo_cliente_id,plan_id,precio_mensual,fecha_inicio,fecha_vencimiento)
        SELECT cliente_id,id,$2,$3,$4,$5 FROM vehiculos_clientes WHERE id=$1 RETURNING id`,[vehiculo,plan,p.precio_mensual,inicio,fin],c);
});
exports.activarFicha = d => transaccion(async c => {
    const cliente=V.id(d.cliente_id,'Cliente'), vehiculo=idOpcional(d.vehiculo_cliente_id,'Vehículo');
    const plan=V.id(d.plan_id,'Plan'), inicio=fecha(d.fecha_inicio,'Fecha de inicio');
    await bloquearCliente(c,cliente);
    const ficha=existe(await uno(`SELECT activo,(${fechaLocal})::text AS hoy FROM clientes WHERE id=$1 FOR SHARE`,[cliente],c),'Cliente no encontrado.');
    if (!ficha.activo || inicio<ficha.hoy) V.error('Elegí un cliente activo y una fecha de inicio de hoy en adelante.',409);
    if (vehiculo!==null) {
        await vehiculoActivo(c,vehiculo);
        if (!await uno('SELECT id FROM vehiculos_clientes WHERE id=$1 AND cliente_id=$2',[vehiculo,cliente],c))
            V.error('El vehículo no corresponde al cliente.',409);
    }
    const p=await planActivo(c,plan);
    if (Number(p.precio_mensual)<=0) V.error('Definí un precio mensual mayor que cero para activar el plan.',409);
    await sinSuperposicion(c,cliente,vehiculo,inicio,null);
    return uno(`INSERT INTO suscripciones(cliente_id,vehiculo_cliente_id,plan_id,precio_mensual,fecha_inicio,mensual,estado)
        VALUES($1,$2,$3,$4,$5,true,'activa') RETURNING id`,[cliente,vehiculo,plan,p.precio_mensual,inicio],c);
});
exports.estadoSuscripcion = (d,id) => transaccion(async c => {
    id=V.id(id);
    const nuevo=seleccion(d.estado,['activa','cancelada'],'Estado');
    const ficha=existe(await uno('SELECT cliente_id FROM suscripciones WHERE id=$1',[id],c),'Suscripción no encontrada.');
    await bloquearCliente(c,ficha.cliente_id);
    const s=existe(await uno(`SELECT *,fecha_inicio::text AS inicio_iso,fecha_vencimiento::text AS fin_iso,
        fecha_vencimiento<${fechaLocal} AS vencida FROM suscripciones WHERE id=$1 FOR UPDATE`,[id],c),'Suscripción no encontrada.');
    if (nuevo==='activa' && s.estado!=='pendiente' || nuevo==='cancelada' && !['pendiente','activa'].includes(s.estado))
        V.error('Cambio de estado no permitido.',409);
    if (nuevo==='activa') {
        if (s.vencida) V.error('El período de vigencia ya terminó.',409);
        if (s.vehiculo_cliente_id) await vehiculoActivo(c,s.vehiculo_cliente_id);
        await planActivo(c,s.plan_id);
        await sinSuperposicion(c,s.cliente_id,s.vehiculo_cliente_id,s.inicio_iso,s.fin_iso,id);
    }
    return uno('UPDATE suscripciones SET estado=$2 WHERE id=$1 RETURNING id',[id,nuevo],c);
});


exports.registrarMensualidad = (d,id,usuario) => transaccion(async c => {
    if (usuario.rol!=='admin') V.error('Solo administración puede registrar una mensualidad.',403);
    id=V.id(id);
    const periodo=fecha(d.periodo,'Período de cobro');
    const metodo=seleccion(d.metodo,['efectivo','tarjeta','transferencia'],'Método de pago');
    const tarjeta=metodo==='tarjeta' ? seleccion(d.tipo_tarjeta,['debito','credito'],'Tipo de tarjeta') : null;
    const operacion=V.texto(d.operacion_id,'Operación',36);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(operacion))
        V.error('Operación no válida. Recargá la pantalla.');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::uuid::text,0))',[operacion]);
    const repetida=await uno(`SELECT id,suscripcion_id,usuario_id,metodo,tipo_tarjeta,periodo_desde::text AS periodo
        FROM pagos WHERE operacion_id=$1`,[operacion],c);
    if (repetida) {
        if (repetida.suscripcion_id!==id || repetida.usuario_id!==usuario.id || repetida.metodo!==metodo
            || repetida.tipo_tarjeta!==tarjeta || repetida.periodo!==periodo)
            V.error('La operación ya se usó. Recargá la pantalla.',409);
        return repetida;
    }
    const ficha=existe(await uno('SELECT cliente_id FROM suscripciones WHERE id=$1',[id],c),'Suscripción no encontrada.');
    await bloquearCliente(c,ficha.cliente_id);
    await uno('SELECT id FROM suscripciones WHERE id=$1 FOR UPDATE',[id],c);
    const s=await uno(`SELECT s.*,s.hoy::text AS hoy_iso,s.proximo_pago::text AS proximo_iso,c.activo AS cliente_activo,
        CONCAT('Mensualidad · ',p.nombre,' · ',c.nombre) AS concepto,
        (s.fecha_inicio + make_interval(months => 1
            + (EXTRACT(YEAR FROM s.proximo_pago)::int-EXTRACT(YEAR FROM s.fecha_inicio)::int)*12
            + EXTRACT(MONTH FROM s.proximo_pago)::int-EXTRACT(MONTH FROM s.fecha_inicio)::int))::date::text AS siguiente
        FROM suscripciones_vigencia s JOIN clientes c ON c.id=s.cliente_id JOIN planes p ON p.id=s.plan_id WHERE s.id=$1`,[id],c);
    if (!s.mensual || s.estado!=='activa' || !s.cliente_activo)
        V.error('La ficha no está habilitada para cobrar mensualidades.',409);
    if (periodo!==s.proximo_iso || s.proximo_iso>s.hoy_iso)
        V.error('Ese período no está pendiente. Recargá la ficha.',409);
    const { vencida }=await uno(`SELECT ${fechaLocal}>($1::date+${gracia}) AS vencida`,[periodo],c);
    if (vencida) V.error('Venció el plazo de gracia. Activá una ficha nueva para retomar la cobertura.',409);
    if (s.vehiculo_cliente_id!==null) await vehiculoActivo(c,s.vehiculo_cliente_id);
    await sinSuperposicion(c,s.cliente_id,s.vehiculo_cliente_id,periodo,s.siguiente,id,gracia);
    return uno(`INSERT INTO pagos(suscripcion_id,periodo_desde,periodo_hasta,usuario_id,monto,
        monto_entregado,metodo,tipo_tarjeta,referencia,operacion_id)
        VALUES($1,$2,$3,$4,$5,$5,$6,$7,left($8,150),$9) RETURNING id`,
        [id,periodo,s.siguiente,usuario.id,s.precio_mensual,metodo,tarjeta,s.concepto,operacion],c);
});
