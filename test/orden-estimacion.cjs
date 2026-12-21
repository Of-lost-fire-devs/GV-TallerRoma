const assert=require('node:assert/strict');

module.exports=async({api,req,csrf,db,cliente,vehiculo,producto})=>{
    const url='/admin/presupuestos/nuevo';
    const nuevo=await req(url+'?unidad='+vehiculo.id);
    assert.equal(nuevo.status,200);
    const html=await nuevo.text();
    assert.match(html,new RegExp(`name="unidad" value="${vehiculo.id}"`));
    assert.match(html,new RegExp(`<option value="${cliente.id}" selected>`));

    const form=await req(url,{method:'POST',body:new URLSearchParams({_csrf:csrf,unidad:vehiculo.id,
        cliente_id:cliente.id,codigo:producto.codigo,cantidad:1,mensaje:'Cálculo de prueba'})});
    assert.equal(form.status,303);
    const destino=form.headers.get('location');
    assert.match(destino,/^\/admin\/ordenes\?volver=estimacion&presupuesto=\d+$/);
    const id=Number(new URL(destino,'http://localhost').searchParams.get('presupuesto'));
    const {rows:[item]}=await db.query('SELECT orden_id FROM presupuestos WHERE id=$1',[id]);
    assert.equal(item.orden_id,null);
    const opciones='/ordenes/presupuestos?vehiculo='+vehiculo.id;
    const elegido=(await api(opciones)).find(p=>p.id===id);
    assert(elegido);
    assert.equal(elegido.estado,'pendiente');
    const antes=(await db.query('SELECT stock FROM productos WHERE id=$1',[producto.id])).rows[0].stock;
    const datos={tipo:'reparacion',motivo:'Presupuesto desde orden',mano_obra:20,vehiculo_cliente_id:vehiculo.id,
        costo_estimado:Number(elegido.total)+20,presupuesto_id:id};
    await api('/ordenes','POST',{...datos,costo_estimado:20},409);
    const ajeno=await api('/clientes','POST',{tipo:'particular',nombre:'Titular distinto para estimación'},201);
    const {rows:[unidadAjena]}=await db.query(`INSERT INTO vehiculos_clientes (cliente_id,vehiculo_id,patente)
        SELECT $1,vehiculo_id,'AJENA-1' FROM vehiculos_clientes WHERE id=$2 RETURNING id`,[ajeno.id,vehiculo.id]);
    assert(!(await api('/ordenes/presupuestos?vehiculo='+unidadAjena.id)).some(p=>p.id===id));
    await api('/ordenes','POST',{...datos,vehiculo_cliente_id:unidadAjena.id},409);
    const orden=await api('/ordenes','POST',datos,201);
    assert.equal(Number(orden.costo_estimado),datos.costo_estimado);
    assert.equal((await db.query('SELECT orden_id FROM presupuestos WHERE id=$1',[id])).rows[0].orden_id,orden.id);
    assert(!(await api(opciones)).some(p=>p.id===id),'No reutilizar una cotización ya vinculada a otra orden');
    assert((await api(opciones+'&orden='+orden.id)).some(p=>p.id===id));
    assert((await api('/ordenes/'+orden.id)).historial.some(h=>h.observaciones.includes('presupuesto #'+id)));
    const editada=await api('/ordenes/'+orden.id,'PUT',{...datos,progreso:0,mano_obra:30,
        costo_estimado:Number(elegido.total)+30});
    assert.equal(Number(editada.costo_estimado),Number(elegido.total)+30);
    assert.equal((await db.query('SELECT stock FROM productos WHERE id=$1',[producto.id])).rows[0].stock,antes);
    console.log('OK: presupuesto de orden validado por cliente, cotización y vínculo; sin tocar stock');
};
