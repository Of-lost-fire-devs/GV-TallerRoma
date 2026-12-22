const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async ({db,req,form,hoy}) => {
    const portada = async () => (await req('/')).text();
    const html = async ruta => (await req(ruta)).text();
    const uno = async (sql,params=[]) => (await db.query(sql,params)).rows[0];

    assert.doesNotMatch(await portada(),/Planes de asistencia vial/);
    assert.doesNotMatch(await html('/admin'),/Incluye mensualidades/);
    const planes=[
        {nombre:'Club Particular de prueba',descripcion:'Cobertura urbana de prueba',precio_mensual:'35.00',cobertura_km:'20',beneficios:'Grúa local\nAtención telefónica',publicado:'true',orden_publico:'10'},
        {nombre:'Club Empresa de prueba',descripcion:'Plan de flotas de prueba',precio_mensual:'70.00',publicado:'true',orden_publico:'20'},
        {nombre:'Club Ampliado de prueba',descripcion:'Plan de cobertura ampliada',precio_mensual:'95.00',publicado:'true',orden_publico:'30'},
        {nombre:'Club interno no publicar',precio_mensual:'20.00',publicado:'false'}
    ];
    for (const p of planes) await form('/admin/planes',p);
    const inicial=await portada();
    for (const p of planes.slice(0,3)) assert.ok(inicial.includes(p.nombre));
    assert.doesNotMatch(inicial,/Club interno no publicar/);
    assert.match(inicial,/Cobertura urbana de prueba/);
    assert.match(inicial,/Grúa local/);
    const plan=await uno('SELECT id FROM planes WHERE nombre=$1',[planes[0].nombre]);
    await form('/admin/planes/'+plan.id,{...planes[0],activo:'true',descripcion:'Descripción editada en el panel'});
    assert.match(await portada(),/Descripción editada en el panel/);
    assert.match(await html('/contacto?plan='+plan.id),/Club Particular de prueba/);

    const cliente=await uno("INSERT INTO clientes(nombre,tipo) VALUES('Particular mensual demo','particular') RETURNING id");
    const empresa=await uno("INSERT INTO clientes(nombre,tipo) VALUES('Empresa mensual demo','empresa') RETURNING id");
    const modelo=await uno("SELECT id FROM vehiculos LIMIT 1");
    const unidad=await uno("INSERT INTO vehiculos_clientes(cliente_id,vehiculo_id,patente) VALUES($1,$2,'AA123ZZ') RETURNING id",[empresa.id,modelo.id]);
    const ficha={cliente_id:cliente.id,plan_id:plan.id,fecha_inicio:hoy};
    await form('/admin/suscripciones/activar',{...ficha,vehiculo_cliente_id:unidad.id},409);
    await form('/admin/suscripciones/activar',ficha);
    await form('/admin/suscripciones/activar',ficha,409);
    const s=await uno('SELECT id FROM suscripciones WHERE cliente_id=$1 AND mensual',[cliente.id]);
    await form('/admin/suscripciones/activar',{...ficha,cliente_id:empresa.id,vehiculo_cliente_id:unidad.id});
    const e=await uno('SELECT id FROM suscripciones WHERE cliente_id=$1 AND mensual',[empresa.id]);
    assert.match(await html('/admin/suscripciones'),/Mensualidad impaga/);
    assert.doesNotMatch(await html('/admin'),/Incluye mensualidades/);

    const pago={periodo:hoy,metodo:'transferencia',operacion_id:randomUUID()};
    await form('/admin/suscripciones/'+s.id+'/pagos',pago);
    await form('/admin/suscripciones/'+s.id+'/pagos',pago);
    await form('/admin/suscripciones/'+s.id+'/pagos',{...pago,operacion_id:randomUUID()},409);
    const asiento=await uno('SELECT id,monto::text,metodo,periodo_desde::text AS desde,periodo_hasta::text AS hasta FROM pagos WHERE suscripcion_id=$1',[s.id]);
    assert.equal(asiento.monto,'35.00');
    assert.equal(asiento.metodo,'transferencia');
    assert.equal(asiento.desde,hoy);
    assert.ok(asiento.hasta>hoy);
    assert.equal((await uno('SELECT COUNT(*)::int AS n FROM pagos WHERE suscripcion_id=$1',[s.id])).n,1);
    assert.match(await html('/admin/suscripciones'),/Al día/);
    assert.match(await html('/admin'),/Incluye mensualidades[\s\S]*35,00/);
    assert.match(await html('/admin/pagos?desde='+hoy),/Mensualidad · Club Particular de prueba/);
    assert.doesNotMatch(await html('/admin/pagos?desde=2000-01-01'),/Incluye mensualidades/);
    await form('/admin/pagos/'+asiento.id+'/anular',{motivo:'Anulación ficticia de prueba'});
    assert.doesNotMatch(await html('/admin'),/Incluye mensualidades/);
    assert.match(await html('/admin/suscripciones'),/Mensualidad impaga/);

    await db.query('UPDATE suscripciones SET fecha_inicio=$2::date-7 WHERE id=$1',[e.id,hoy]);
    assert.match(await html('/admin/suscripciones'),/Último día de gracia/);
    await form('/admin/asistencias',{vehiculo_cliente_id:unidad.id,tipo:'grua',ubicacion:'Prueba de grace'});
    assert.equal((await uno('SELECT suscripcion_id FROM asistencias WHERE vehiculo_cliente_id=$1 ORDER BY id DESC LIMIT 1',[unidad.id])).suscripcion_id,e.id);

    await db.query('UPDATE suscripciones SET fecha_inicio=$2::date-8 WHERE id=$1',[e.id,hoy]);
    assert.match(await html('/admin/suscripciones'),/Desactivada por falta de pago/);
    await form('/admin/asistencias',{vehiculo_cliente_id:unidad.id,tipo:'grua',ubicacion:'Prueba de suspensión'});
    assert.equal((await uno('SELECT suscripcion_id FROM asistencias WHERE vehiculo_cliente_id=$1 ORDER BY id DESC LIMIT 1',[unidad.id])).suscripcion_id,null);
    await form('/admin/suscripciones/'+e.id+'/estado',{estado:'cancelada'});
    assert.match(await html('/admin/suscripciones'),/Desactivada manualmente/);
    await form('/admin/suscripciones/'+s.id+'/estado',{estado:'cancelada'});
    console.log('OK: planes públicos editables, alta particular/empresa, mensualidad única, caja, anulación y límite de siete días');
};
