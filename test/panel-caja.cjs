'use strict';
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const net = require('node:net');

const port = Number(process.env.ROMA_TEST_DB_PORT), password = process.env.ROMA_TEST_DB_PASSWORD;
if (!Number.isInteger(port) || port < 1 || !password) throw new Error('Usá una base local vacía y descartable.');
const host='127.0.0.1', user='taller_roma_app', database='taller_roma';
const db=new Pool({host,port,password,user,database});
const storage=mkdtempSync(join(tmpdir(),'roma-panel-'));
let child, base, cookie, csrf;
const run = (sql,params) => db.query(sql,params);
async function req(path, method='GET', body) {
    const r=await fetch(base+path,{method,body:body && new URLSearchParams({_csrf:csrf,...body}),
        redirect:'manual',headers:cookie ? {Cookie:cookie} : {},signal:AbortSignal.timeout(4000)});
    const nuevo=r.headers.get('set-cookie');
    if(nuevo) cookie=nuevo.split(';')[0];
    return r;
}
async function iniciar() {
    const s=net.createServer().listen(0,host);
    await once(s,'listening');
    const appPort=s.address().port;
    await new Promise((resolve,reject)=>s.close(e=>e ? reject(e) : resolve()));
    base=`http://${host}:${appPort}`;
    child=spawn(process.execPath,['backend/server.js'],{stdio:'inherit',env:{...process.env,
        NODE_ENV:'development',HOST:host,PORT:String(appPort),DB_HOST:host,DB_PORT:String(port),DB_PASSWORD:password,
        DB_USER:user,DB_NAME:database,DB_SSL:'false',DB_SSL_CA_FILE:'',SESSION_SECRET:randomUUID(),STORAGE_DIR:storage}});
    for(let i=0;i<40;i++){
        try{if((await req('/prueba-servidor')).ok)return;}catch{}
        await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.fail('No arrancó Taller Roma.');
}
function cuenta(html,titulo,n) {
    const tarjeta=html.split(`<span>${titulo}</span>`)[1]?.split('</article>')[0];
    assert.match(tarjeta || '',new RegExp(`<strong>${n}</strong>`));
}
async function main(){
    assert.equal((await run("SELECT to_regclass('public.usuarios') AS existente")).rows[0].existente,null,'Solo base descartable vacía.');
    await run(readFileSync('database/schema.sql','utf8'));
    await run(readFileSync('database/seed.sql','utf8'));
    for(const archivo of ['003_cobros_y_ventas.sql','004_panel_y_retiros.sql','005_presupuestos_vistos.sql','006_anular_gastos.sql']){
        const sql=readFileSync('database/migrations/'+archivo,'utf8');
        await run(sql); await run(sql);
    }
    const hash=await bcrypt.hash('solo-demo-tr',4);
    const {rows:[a,t]}=await run(`INSERT INTO usuarios(nombre,usuario,email,password_hash,rol) VALUES
        ('Admin test','admin_panel','admin@example.invalid',$1,'admin'),
        ('Técnico test','tec_panel','tec@example.invalid',$1,'tecnico') RETURNING id`,[hash]);
    const {rows:[c]}=await run("INSERT INTO clientes(nombre) VALUES('Cliente panel') RETURNING id");
    const {rows:[m]}=await run("INSERT INTO vehiculos(marca,modelo,tipo) VALUES('Modelo panel','Uno','auto') RETURNING id");
    const {rows:[v]}=await run("INSERT INTO vehiculos_clientes(cliente_id,vehiculo_id,patente) VALUES($1,$2,'PNL001') RETURNING id",[c.id,m.id]);
    const dia="((now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')";
    const {rows:[{hoy,ayer}]}=await run(`SELECT to_char(${dia} AT TIME ZONE 'America/Argentina/Buenos_Aires','YYYY-MM-DD') hoy,
        to_char((${dia}-interval '1 second') AT TIME ZONE 'America/Argentina/Buenos_Aires','YYYY-MM-DD') ayer`);
    const insertar=async(estado,hora,motivo,tecnico=null)=>(await run(`INSERT INTO ordenes_trabajo
        (vehiculo_cliente_id,creado_por,tecnico_id,estado,motivo,creado_en) VALUES($1,$2,$3,$4,$5,${hora}) RETURNING id`,
        [v.id,a.id,tecnico,estado,motivo])).rows[0].id;
    const anterior=await insertar('pendiente',dia+"-interval '1 second'",'pendiente anterior',t.id);
    const nuevo=await insertar('pendiente',dia,'pendiente nuevo');
    await insertar('listo',dia,'listo');
    const entregado=await insertar('entregado',dia,'entregado');
    await run(`INSERT INTO asistencias(vehiculo_cliente_id,creado_por,tipo,estado,ubicacion,creado_en)
        VALUES($1,$2,'grua','pendiente','Hoy',${dia}),($1,$2,'grua','pendiente','Ayer',${dia}-interval '1 second'),
        ($1,$2,'grua','finalizado','Ya atendido',${dia})`,[v.id,a.id]);
    await run(`INSERT INTO pagos(orden_id,usuario_id,monto,metodo,creado_en,anulado_en) VALUES
        ($1,$2,30000,'efectivo',${dia},NULL),($1,$2,50000,'efectivo',${dia}-interval '1 second',NULL),
        ($1,$2,1000,'tarjeta',${dia},now())`,[entregado,a.id]);
    await iniciar();
    async function ingresar(identificador,destino) {
        cookie=undefined;
        csrf=(await (await req('/login')).text()).match(/name="_csrf" value="([^"]+)"/)[1];
        const r=await req('/login','POST',{identificador,password:'solo-demo-tr'});
        assert.equal(r.headers.get('location'),destino);
        const ruta=destino==='/admin' ? '/admin/ordenes' : destino;
        const html=await (await req(ruta)).text();
        csrf=html.match(/name="csrf-token" content="([^"]+)"/)?.[1] || html.match(/name="_csrf" (?:type="hidden" )?value="([^"]+)"/)?.[1];
        assert.ok(csrf);
    }
    await ingresar('admin_panel','/admin');
    const pagina = async () => {
        const r=await req('/admin');
        assert.equal(r.status,200);
        return r.text();
    };
    let html=await pagina();
    cuenta(html,'Trabajos pendientes',2);cuenta(html,'En taller',0);
    assert.match(html,/1 de hoy · 1 anteriores/);
    cuenta(html,'Listos para entregar',1);cuenta(html,'Asistencia vial',1);
    assert.doesNotMatch(html,new RegExp(`/admin/ordenes\\?orden=${entregado}"`));
    assert.match(html,/30\.000,00/);
    assert.doesNotMatch(html,/50\.000,00/);
    const f=await req(`/admin/api/ordenes?desde=${ayer}&hasta=${ayer}`);
    assert.deepEqual((await f.json()).datos.ordenes.map(o=>o.id),[anterior]);
    assert.equal((await req('/admin/api/ordenes?desde=2026-02-30')).status,400);
    const op=randomUUID();
    for(let i=0;i<2;i++) assert.equal((await req('/admin/caja/retiros','POST',{concepto:'Combustible prueba',monto:'5.000,00',operacion:op})).status,303);
    html=await pagina();
    assert.match(html,/25\.000,00/);
    const {rows:[actual]}=await run("SELECT id FROM caja_retiros WHERE operacion_id=$1",[op]);
    assert.equal((await run('SELECT count(*)::INT AS total FROM caja_retiros')).rows[0].total,1);
    const {rows:[historico]}=await run(`INSERT INTO caja_retiros(usuario_id,monto,concepto,operacion_id,creado_en)
        VALUES($1,55000,'Gasto de ayer',$2,${dia}-interval '1 second') RETURNING id`,[a.id,randomUUID()]);
    const compras=(d,h=d)=>'/admin/pagos?desde='+d+'&hasta='+h;
    let cobros=await (await req(compras(ayer))).text();
    assert.match(cobros,/Gasto de ayer/);
    assert.doesNotMatch(cobros,/Combustible prueba/);
    assert.match(cobros,/-\$\s*5\.000,00/);
    const baja='/admin/pagos/gastos/'+historico.id+'/anular?desde='+ayer+'&hasta='+ayer;
    assert.equal((await req(baja,'POST',{motivo:'Sin seguridad',_csrf:''})).status,403);
    const respuesta=await req(baja,'POST',{motivo:'Monto duplicado'});
    assert.equal(respuesta.status,303);
    assert.match(respuesta.headers.get('location'),new RegExp('desde='+ayer+'.*#gastos$'));
    assert.equal((await req(baja,'POST',{motivo:'Otra vez'})).status,409);
    cobros=await (await req(compras(ayer,hoy))).text();
    assert.match(cobros,/Monto duplicado/);
    assert.match(cobros,/75\.000,00/);
    assert.equal((await req('/admin/caja/retiros/'+actual.id+'/anular','POST',{motivo:'Gasto de prueba'})).status,303);
    assert.match(await pagina(),/30\.000,00/);
    assert.doesNotMatch(await pagina(),/Combustible prueba/);
    const datos=await run('SELECT anulado_por,motivo_anulacion FROM caja_retiros WHERE id=$1',[actual.id]);
    assert.deepEqual(datos.rows,[{anulado_por:a.id,motivo_anulacion:'Gasto de prueba'}]);
    await ingresar('tec_panel','/tecnico');
    assert.equal((await req('/admin/caja/retiros/'+actual.id+'/anular','POST',{motivo:'No autorizado'})).status,403);
    assert.doesNotMatch(await (await req('/tecnico/pagos')).text(),/Detalle de gastos|Combustible prueba/);
    assert.equal((await req(`/tecnico/ordenes/${nuevo}/recepcion`,'POST',{})).status,404);
    assert.equal((await req(`/tecnico/ordenes/${anterior}/recepcion`,'POST',{})).status,303);
    assert.equal((await req('/admin/caja/retiros','POST',{concepto:'No',monto:'1',operacion:randomUUID()})).status,403);
    await ingresar('admin_panel','/admin');
    assert.equal((await req(`/admin/api/ordenes/${anterior}/recepcion`,'POST',{})).status,200);
    assert.equal((await run('SELECT count(*)::INT AS total FROM historial_ordenes WHERE orden_id=$1',[anterior])).rows[0].total,1);
    html=await pagina();cuenta(html,'Trabajos pendientes',1);cuenta(html,'En taller',1);
    console.log('OK: panel, límite diario argentino, histórico filtrable, retiro idempotente, anulación auditada y recepción autorizada.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
    if(child?.exitCode===null){const salida=once(child,'exit');child.kill();await salida;}
    await db.end();rmSync(storage,{recursive:true,force:true});
});
