const assert = require('node:assert/strict');

function navegador(origin) {
    let cookie, csrf;
    const req = async (ruta,opts={})=>{
        const r=await fetch(origin+ruta,{...opts,redirect:'manual',headers:{
            'X-Forwarded-Proto':'https',...(cookie ? {cookie} : {}),...opts.headers
        }});
        const recibido=r.headers.get('set-cookie');
        if (recibido) cookie=recibido.split(';')[0];
        return r;
    };
    const pagina = async (ruta,esperado=200)=>{
        const r=await req(ruta), html=await r.text();
        assert.equal(r.status,esperado,ruta+' '+html.slice(0,500));
        if (esperado===200) csrf=html.match(/name="_csrf"[^>]*value="([^"]+)"/)?.[1] ??
            html.match(/name="csrf-token" content="([^"]+)"/)?.[1] ?? csrf;
        return html;
    };
    const post = async (ruta,datos,esperado=303,token=true)=>{
        const body=new URLSearchParams(token?{_csrf:csrf}:{});
        for(const [k,v] of Object.entries(datos)) for(const valor of [v].flat()) body.append(k,valor);
        const r=await req(ruta,{method:'POST',body}), html=await r.text();
        assert.equal(r.status,esperado,ruta+' '+html.slice(0,500));
        return { destino:r.headers.get('location'),html };
    };
    const api = async (ruta,method,datos,esperado=200)=>{
        const r=await req('/admin/api'+ruta,{method,headers:{'Content-Type':'application/json'},
            body:JSON.stringify({_csrf:csrf,...datos})});
        const j=await r.json();
        assert.equal(r.status,esperado,JSON.stringify(j));
        return j.datos;
    };
    const login = async (identificador,password,destino='/cliente')=>{
        cookie=undefined;
        await pagina('/login');
        assert.equal((await post('/login',{identificador,password},302)).destino,destino);
    };
    return { req,pagina,post,api,login };
}

module.exports=async ({ origin, db, cliente, vehiculo, orden, presupuesto, producto, fotoPrivada })=>{
    const admin=navegador(origin), portal=navegador(origin), visitante=navegador(origin);
    await admin.login('demo_admin','ficticio-no-usar-2026','/admin');
    await admin.pagina('/admin/portal-clientes');
    const alta={cliente_id:cliente.id,usuario:'cliente_demo',email:'portal@example.invalid',password:'clave-temporal-portal-2026'};
    await admin.post('/admin/portal-clientes',alta);
    await admin.post('/admin/portal-clientes',alta,409);

    const fichaAjena=(await db.query("INSERT INTO clientes (nombre) VALUES ('Ficha ajena de prueba') RETURNING id")).rows[0];
    const equipoAjeno=(await db.query(`INSERT INTO vehiculos_clientes (cliente_id,vehiculo_id,patente)
        SELECT $1,vehiculo_id,'EQUIPO-AJENO-TEST' FROM vehiculos_clientes WHERE id=$2 RETURNING id`,[fichaAjena.id,vehiculo.id])).rows[0];
    const ordenAjena=(await db.query(`INSERT INTO ordenes_trabajo (vehiculo_cliente_id,creado_por,motivo)
        SELECT $1,creado_por,'Trabajo ajeno' FROM ordenes_trabajo WHERE id=$2 RETURNING id`,[equipoAjeno.id,orden.id])).rows[0];
    const cotizacionAjena=(await db.query(`INSERT INTO presupuestos(cliente_id,estado_id)
        SELECT $1,id FROM estados_presupuesto WHERE codigo='pendiente' RETURNING id`,[fichaAjena.id])).rows[0];
    assert.equal((await visitante.req('/cliente')).headers.get('location'),'/login');
    await portal.login(alta.usuario,alta.password);
    assert.equal((await portal.req('/cliente')).headers.get('location'),'/cliente/clave');
    assert.equal((await portal.req('/cliente/ordenes/'+orden.id)).headers.get('location'),'/cliente/clave');
    await portal.pagina('/cliente/clave');
    await portal.post('/cliente/clave',{actual:'clave equivocada',password:'clave-definitiva-portal-2026'},400);
    await portal.post('/cliente/clave',{actual:alta.password,password:'clave-definitiva-portal-2026'});
    await portal.login(alta.usuario,'clave-definitiva-portal-2026');
    const resumen=await portal.pagina('/cliente');
    assert.match(resumen,/FICTICIO-00/);
    assert.match(resumen,new RegExp('TR-'+orden.id+' ·'));
    assert.doesNotMatch(resumen,/EQUIPO-AJENO-TEST/);
    assert.doesNotMatch(resumen,new RegExp('Presupuesto #'+presupuesto.id+'<'));
    assert.equal((await portal.req('/cliente')).headers.get('cache-control'),'no-store');
    await portal.pagina('/admin/portal-clientes',403);
    await portal.pagina(fotoPrivada,403);
    await portal.pagina('/cliente/ordenes/'+ordenAjena.id,404);
    await portal.pagina('/cliente/presupuestos/'+presupuesto.id,404);
    await portal.pagina('/cliente/presupuestos/'+cotizacionAjena.id,404);
    await portal.pagina('/cliente/ordenes/'+orden.id);
    const rutaNota='/cliente/ordenes/'+orden.id+'/notas';
    await portal.post(rutaNota,{mensaje:'No se debe guardar sin token'},403,false);
    await portal.post('/cliente/ordenes/'+ordenAjena.id+'/notas',{mensaje:'No se debe guardar en esta orden'},404);
    await portal.post(rutaNota,{mensaje:'El motor se apaga al calentarse <b>texto literal</b>'});
    const adminHtml=await admin.pagina('/admin/portal-clientes');
    assert.match(adminHtml,/El motor se apaga al calentarse &lt;b&gt;texto literal&lt;\/b&gt;/);
    const nota=(await db.query('SELECT id FROM notas_cliente_orden WHERE orden_id=$1',[orden.id])).rows[0];
    await admin.post('/admin/portal-clientes/notas/'+nota.id+'/leer',{});
    assert.match(await portal.pagina('/cliente/ordenes/'+orden.id),/Leída por el taller/);

    await admin.post('/admin/portal-clientes/presupuestos/'+presupuesto.id+'/publicar',{},400);
    await admin.post('/admin/portal-clientes/presupuestos/'+presupuesto.id+'/publicar',{confirmar:true});
    assert.match(await portal.pagina('/cliente/presupuestos/'+presupuesto.id),/Total confirmado por el taller/);
    const altaAjena={cliente_id:fichaAjena.id,usuario:'otro_cliente_demo',email:'otro-portal@example.invalid',password:'otra-clave-temporal-portal-2026'};
    await admin.post('/admin/portal-clientes',altaAjena);
    const ajeno=navegador(origin);
    await ajeno.login(altaAjena.usuario,altaAjena.password);
    await ajeno.pagina('/cliente/clave');
    await ajeno.post('/cliente/clave',{actual:altaAjena.password,password:'otra-clave-definitiva-portal-2026'});
    await ajeno.login(altaAjena.usuario,'otra-clave-definitiva-portal-2026');
    assert.match(await ajeno.pagina('/cliente'),/EQUIPO-AJENO-TEST/);
    await ajeno.pagina('/cliente/presupuestos/'+presupuesto.id,404);
    await portal.pagina('/cliente/presupuestos/nuevo');
    const nuevo='/cliente/presupuestos/nuevo', item={codigo:[producto.codigo,''],cantidad:['1',''],mensaje:'Cliente solicita repuesto',orden_id:orden.id};
    await portal.post(nuevo,item,403,false);
    await portal.post(nuevo,{codigo:[producto.codigo,producto.codigo],cantidad:['1','1']},400);
    await portal.post(nuevo,{...item,orden_id:ordenAjena.id},404);
    const solicitud=await portal.post(nuevo,item);
    const id=Number(solicitud.destino.match(/presupuestos\/(\d+)/)[1]);
    assert.equal((await db.query('SELECT orden_id FROM presupuestos WHERE id=$1',[id])).rows[0].orden_id,orden.id);
    const detalle='/cliente/presupuestos/'+id;
    assert.match(await portal.pagina(detalle),/Todavía no hay una respuesta publicada/);
    await admin.api('/presupuestos/'+id+'/revision','PATCH',{productos:[{producto_id:producto.id,cantidad_confirmada:1,precio_confirmado:'12.50'}]});
    const borrador=await portal.pagina(detalle);
    assert.doesNotMatch(borrador,/12,50|Total confirmado/);
    await admin.api('/presupuestos/'+id+'/respuesta','POST',{mensaje:'Precio de prueba confirmado',publicar_cliente:true},201);
    const recibido=await portal.pagina(detalle);
    assert.match(recibido,/12,50/);
    assert.match(recibido,/Precio de prueba confirmado/);
    assert.match(recibido,/El presupuesto no reserva repuestos ni realiza cobros/);
    assert.equal((await db.query('SELECT stock FROM productos WHERE id=$1',[producto.id])).rows[0].stock,4);

    await admin.api('/clientes/'+cliente.id+'/estado','PATCH',{activo:false});
    await admin.api('/clientes/'+cliente.id+'/estado','PATCH',{activo:true});
    assert.equal((await portal.req('/cliente')).headers.get('location'),'/login');
    await portal.login(alta.usuario,'clave-definitiva-portal-2026');

    const cuenta=(await db.query('SELECT id FROM usuarios WHERE usuario=$1',[alta.usuario])).rows[0];
    await admin.post('/admin/portal-clientes/cuentas/'+cuenta.id+'/estado',{activo:false});
    await admin.post('/admin/portal-clientes/cuentas/'+cuenta.id+'/estado',{activo:true});
    assert.equal((await portal.req('/cliente')).headers.get('location'),'/login');
    await portal.login(alta.usuario,'clave-definitiva-portal-2026');
    await admin.post('/admin/portal-clientes/cuentas/'+cuenta.id+'/clave',{password:'segunda-temporal-portal-2026'});
    assert.equal((await portal.req('/cliente')).headers.get('location'),'/login');
    await portal.login(alta.usuario,'segunda-temporal-portal-2026');
    assert.equal((await portal.req('/cliente')).headers.get('location'),'/cliente/clave');
    await portal.pagina('/cliente/clave');
    await portal.post('/cliente/clave',{actual:'segunda-temporal-portal-2026',password:'clave-final-navegador-portal-2026'});
    console.log('OK: portal aislado por cliente, cambio de clave, notas, CSRF, presupuesto privado y publicado, revocación de sesiones y migración repetible');
};
