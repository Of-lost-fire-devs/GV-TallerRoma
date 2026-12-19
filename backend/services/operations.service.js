const db = require('../config/database');
const V = require('../utils/validation');
const bcrypt = require('bcrypt');

const tiposAsistencia = ['grua','traslado','bateria','neumatico','cerrajeria','mecanica','otro'];
const tiposVehiculo = ['auto','moto','camioneta','camion','utilitario','tractor','excavadora','grua','maquinaria','otro'];
const metodos = ['efectivo','transferencia','tarjeta','otro'];
const pasosAsistencia = {
    pendiente: ['en_camino','cancelado'],
    en_camino: ['en_servicio','cancelado'],
    en_servicio: ['finalizado','cancelado']
};
const selectVehiculo = `SELECT vc.id, CONCAT_WS(' · ', c.nombre, CONCAT_WS(' ', v.marca, v.modelo),
    COALESCE(vc.patente, vc.numero_serie)) AS etiqueta, vc.activo AND c.activo AS activo
    FROM vehiculos_clientes vc JOIN clientes c ON c.id=vc.cliente_id JOIN vehiculos v ON v.id=vc.vehiculo_id`;
const filas = async (sql, valores = [], conexion = db) => (await conexion.query(sql, valores)).rows;
const uno = async (...args) => (await filas(...args))[0];
const existe = (objeto, mensaje) => objeto || V.error(mensaje, 404);
const limite = ' LIMIT 200';
const seleccion = (valor, lista, campo) =>
    lista.includes(valor) ? valor : V.error(`${campo} no válido.`);
const opc = (valor, campo, max) => V.texto(valor, campo, max, false);
const idOpcional = (valor, campo) => valor === '' || valor == null ? null : V.id(valor, campo);
const fecha = (valor, campo) => {
    const d = typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)
        ? new Date(`${valor}T00:00:00Z`) : null;
    if (!d || !Number.isFinite(+d) || d.toISOString().slice(0, 10) !== valor || valor < '1900-01-01')
        V.error(`${campo} no válida.`);
    return valor;
};
async function transaccion(fn) {
    const c = await db.connect();
    try {
        await c.query('BEGIN');
        const resultado = await fn(c);
        await c.query('COMMIT');
        return resultado;
    } catch (error) {
        await c.query('ROLLBACK');
        throw error;
    } finally { c.release(); }
}
async function vehiculoActivo(c, id) {
    const v = existe(await uno(`${selectVehiculo} WHERE vc.id=$1 FOR UPDATE OF vc FOR SHARE OF c`,
        [id], c), 'Vehículo no encontrado.');
    if (!v.activo) V.error('El vehículo o cliente está inactivo.', 409);
    return v;
}

const datosVeh = d => [V.texto(d.marca,'Marca',100), V.texto(d.modelo,'Modelo',100),
    seleccion(d.tipo,tiposVehiculo,'Tipo de vehículo')];
exports.vehiculos = async () => ({ modelos: await filas('SELECT * FROM vehiculos ORDER BY marca,modelo'), tiposVehiculo });
exports.crearModelo = d => uno('INSERT INTO vehiculos(marca,modelo,tipo) VALUES($1,$2,$3) RETURNING id', datosVeh(d));
exports.editarModelo = async (d,id) => existe(await uno(
    'UPDATE vehiculos SET marca=$1,modelo=$2,tipo=$3 WHERE id=$4 RETURNING id',
    [...datosVeh(d),V.id(id)]), 'Modelo no encontrado.');

const ordenesCobro = `SELECT o.id, c.nombre AS cliente, o.estado, o.costo_estimado,
    COALESCE(SUM(p.monto),0) AS pagado, GREATEST(o.costo_estimado-COALESCE(SUM(p.monto),0),0) AS saldo
    FROM ordenes_trabajo o JOIN vehiculos_clientes vc ON vc.id=o.vehiculo_cliente_id
    JOIN clientes c ON c.id=vc.cliente_id LEFT JOIN pagos p ON p.orden_id=o.id AND p.anulado_en IS NULL
    WHERE o.estado IN ('listo','entregado') GROUP BY o.id,c.nombre ORDER BY o.id DESC`;
exports.pagos = async () => ({
    ordenes: await filas(ordenesCobro), metodos,
    pagos: await filas(`SELECT p.*, u.nombre AS responsable FROM pagos p JOIN usuarios u ON u.id=p.usuario_id
        ORDER BY p.id DESC${limite}`)
});
exports.registrarPago = (d, usuario) => transaccion(async c => {
    const id = V.id(d.orden_id, 'Orden'), monto = V.precio(d.monto);
    const metodo = seleccion(d.metodo,metodos,'Método de pago');
    const referencia = opc(d.referencia,'Referencia',150), nota = opc(d.observaciones,'Observaciones',2000);
    const operacion = V.texto(d.operacion_id,'Operación',36);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(operacion))
        V.error('Operación no válida. Recargá la pantalla.');
    const o = existe(await uno('SELECT estado FROM ordenes_trabajo WHERE id=$1 FOR UPDATE',[id],c),'Orden no encontrada.');
    if (!['listo','entregado'].includes(o.estado)) V.error('La orden aún no está lista para registrar un cobro.',409);
    const anterior = await uno('SELECT id,orden_id,usuario_id,monto,metodo,referencia,observaciones FROM pagos WHERE operacion_id=$1',[operacion],c);
    if (anterior) {
        if (anterior.orden_id !== id || anterior.usuario_id !== usuario || Number(anterior.monto) !== Number(monto) ||
            anterior.metodo !== metodo || anterior.referencia !== referencia || anterior.observaciones !== nota)
            V.error('La operación ya se usó. Recargá la pantalla.',409);
        return anterior;
    }
    const pago = await uno(`INSERT INTO pagos(orden_id,usuario_id,monto,metodo,referencia,observaciones,operacion_id)
        SELECT o.id,$2,$3::numeric,$4,$5,$6,$7::uuid FROM ordenes_trabajo o WHERE o.id=$1
        AND $3::numeric > 0
        AND $3::numeric <= o.costo_estimado-COALESCE((SELECT SUM(monto) FROM pagos WHERE orden_id=o.id AND anulado_en IS NULL),0)
        RETURNING id`,[id,usuario,monto,metodo,referencia,nota,operacion],c);
    if (!pago) V.error('Ingresá un monto mayor a cero que no supere el saldo pendiente.',409);
    return pago;
});

exports.anularPago = (d,id,usuario) => transaccion(async c => {
    id=V.id(id);
    const motivo=V.texto(d.motivo,'Motivo de anulación',250);
    const pago=existe(await uno('SELECT orden_id FROM pagos WHERE id=$1',[id],c),'Cobro no encontrado.');
    await c.query('SELECT id FROM ordenes_trabajo WHERE id=$1 FOR UPDATE',[pago.orden_id]);
    const anulado=await uno(`UPDATE pagos SET anulado_en=NOW(),anulado_por=$2,motivo_anulacion=$3
        WHERE id=$1 AND anulado_en IS NULL RETURNING id`,[id,usuario,motivo],c);
    if(!anulado) V.error('Ese registro ya fue anulado.',409);
    return anulado;
});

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

const tecnicosActivos = () => filas("SELECT id,nombre AS etiqueta FROM usuarios WHERE rol='tecnico' AND activo ORDER BY nombre");
exports.asistencias = async () => ({
    tiposAsistencia, pasosAsistencia,
    vehiculos: await filas(`${selectVehiculo} WHERE vc.activo AND c.activo ORDER BY c.nombre,vc.id`),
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
    await vehiculoActivo(c,vehiculo);
    if (tecnico && !await uno("SELECT id FROM usuarios WHERE id=$1 AND activo AND rol='tecnico' FOR SHARE",[tecnico],c))
        V.error('El técnico no está activo.',409);
    const sus = await uno(`SELECT id FROM suscripciones WHERE vehiculo_cliente_id=$1 AND ${vigencia}
        ORDER BY id DESC LIMIT 1 FOR SHARE`,[vehiculo],c);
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

exports.configuracion = async () => ({ tecnicos: await filas("SELECT id,nombre,usuario,email,activo FROM usuarios WHERE rol='tecnico' ORDER BY nombre") });
exports.crearTecnico = async d => {
    const nombre=V.texto(d.nombre,'Nombre',100), usuario=V.texto(d.usuario,'Usuario',50).toLowerCase();
    const email=V.texto(d.email,'Correo',254).toLowerCase();
    if (!/^[a-z0-9_.-]{3,50}$/.test(usuario)) V.error('Usuario no válido.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) V.error('Correo no válido.');
    const clave=d.password;
    if (typeof clave!=='string'||clave.length<12||Buffer.byteLength(clave,'utf8')>72)
        V.error('La contraseña debe tener al menos 12 caracteres y hasta 72 bytes.');
    return uno("INSERT INTO usuarios(nombre,usuario,email,password_hash,rol) VALUES($1,$2,$3,$4,'tecnico') RETURNING id",
        [nombre,usuario,email,await bcrypt.hash(clave,12)]);
};
exports.estadoTecnico = async (d,id) => existe(await uno(
    "UPDATE usuarios SET activo=$2 WHERE id=$1 AND rol='tecnico' RETURNING id",
    [V.id(id),V.booleano(d.activo)]),'Técnico no encontrado.');
exports.notificaciones = async usuario => ({ notificaciones: await filas("SELECT * FROM notificaciones WHERE usuario_id=$1 ORDER BY id DESC LIMIT 200",[usuario]) });
exports.leerNotificacion = async (d,id,usuario) => existe(await uno(
    'UPDATE notificaciones SET leida=TRUE WHERE id=$1 AND usuario_id=$2 RETURNING id',[V.id(id),usuario]),
    'Notificación no encontrada.');

exports.panelTecnico = async usuario => ({
    ordenes: await filas(`SELECT o.id,o.estado,o.progreso,o.motivo,o.diagnostico,o.trabajo_realizado,
        CONCAT_WS(' ', v.marca,v.modelo) AS vehiculo, vc.patente
        FROM ordenes_trabajo o JOIN vehiculos_clientes vc ON vc.id=o.vehiculo_cliente_id
        JOIN vehiculos v ON v.id=vc.vehiculo_id WHERE o.tecnico_id=$1 ORDER BY o.id DESC${limite}`,[usuario]),
    asistencias: await filas(`SELECT id,tipo,estado,ubicacion,destino,descripcion
        FROM asistencias WHERE tecnico_id=$1 ORDER BY id DESC${limite}`,[usuario]),
    ...await exports.notificaciones(usuario), pasosAsistencia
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
exports.inventario = async producto => ({
    productos: await filas('SELECT id,codigo,nombre FROM productos ORDER BY nombre'),
    producto,
    movimientos: await filas(`SELECT m.*, p.codigo,p.nombre,u.nombre AS responsable
        FROM movimientos_stock m JOIN productos p ON p.id=m.producto_id
        LEFT JOIN usuarios u ON u.id=m.usuario_id
        WHERE ($1::integer IS NULL OR m.producto_id=$1) ORDER BY m.id DESC${limite}`,
        [idOpcional(producto,'Producto')])
});
