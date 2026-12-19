const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const sharp = require('sharp');
const fs = require('node:fs');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const net = require('node:net');
const port = Number(process.env.ROMA_TEST_DB_PORT);
const password = process.env.ROMA_TEST_DB_PASSWORD;
if (!Number.isInteger(port) || port < 1 || port > 65535 || !password) {
    throw new Error('Indicá ROMA_TEST_DB_PORT y ROMA_TEST_DB_PASSWORD de una base local descartable.');
}
const host = '127.0.0.1', user = 'taller_roma_app', database = 'taller_roma';
const db = new Pool({ host, port, user, database, password });
const almacenamiento = fs.mkdtempSync(path.join(os.tmpdir(), 'roma-integracion-'));
const secret = randomUUID();
let child, cookie, csrf, origin, puertoApp;

async function reservarPuerto() {
    const server = net.createServer().listen(0, host);
    await once(server, 'listening');
    const libre = server.address().port;
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    return libre === 3002 ? reservarPuerto() : libre;
}

async function iniciar() {
    puertoApp ??= await reservarPuerto();
    origin = `http://${host}:${puertoApp}`;
    child = spawn(process.execPath, ['backend/server.js'], {
        env: { ...process.env, DB_HOST: host, DB_PORT: String(port), DB_USER: user,
            DB_NAME: database, DB_PASSWORD: password, PORT: String(puertoApp), HOST: host,
            SESSION_SECRET: secret, NODE_ENV: 'production', TRUST_PROXY: 'loopback',
            STORAGE_DIR: almacenamiento },
        stdio: 'inherit'
    });
    for (let i = 0; i < 40; i++) {
        if (child.exitCode !== null) break;
        try { if ((await req('/prueba-servidor')).ok) return; } catch {}
        await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.fail('El servidor de prueba no arrancó.');
}

async function detener() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const salida = once(child, 'exit');
    child.kill();
    await salida;
}
async function req(url, opts={}) {
 const r=await fetch(origin+url,{redirect:'manual',...opts,headers:{'X-Forwarded-Proto':'https',...(opts.headers||{}),...(cookie?{cookie}:{})}});
 const c = r.headers.get('set-cookie');
 if (c) {
     cookie = c.split(';')[0];
     if (!cookie.endsWith('=')) assert.match(c, /; Secure/i);
 }
 return r;
}
async function api(url, method='GET', body, expected=200){
 const r=await req('/admin/api'+url,{method,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify({_csrf:csrf,...body})}:{})});const j=await r.json();assert.equal(r.status,expected,url+' '+JSON.stringify(j));return j.datos;
}
async function main() {
 const {rows:[{vacia}]}=await db.query(`SELECT NOT EXISTS (
     SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','f')
 ) AS vacia`);
 assert.ok(vacia, 'Usá una base local sin tablas, creada solo para esta prueba.');
 await db.query(fs.readFileSync('database/schema.sql','utf8'));
 await db.query(fs.readFileSync('database/seed.sql','utf8'));
 await db.query("insert into usuarios(nombre,usuario,email,password_hash,rol) values('Admin ficticio','demo_admin','demo@example.invalid',$1,'admin')",[await bcrypt.hash('ficticio-no-usar-2026',10)]);
 await iniciar();
 let r=await req('/login');assert.equal(r.status,200);csrf=(await r.text()).match(/name="_csrf" value="([^"]+)/)[1];
 r=await req('/login',{method:'POST',body:new URLSearchParams({_csrf:csrf,identificador:'demo_admin',password:'ficticio-no-usar-2026'})});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/admin');
 for(const p of ['/admin','/admin/productos','/admin/presupuestos','/admin/clientes','/admin/ordenes']){r=await req(p);assert.equal(r.status,200,p);const h=await r.text();if(p==='/admin/ordenes')csrf=h.match(/name="csrf-token" content="([^"]+)/)[1];}
 console.log('OK: login de admin y cinco pantallas administrativas');
 const c=await api('/clientes','POST',{tipo:'particular',nombre:'Cliente ficticio'},201);
 const model=await api('/modelos-vehiculos','POST',{marca:'Marca ficticia',modelo:'Modelo ficticio',tipo:'auto'},201);
 const v=await api('/clientes/'+c.id+'/vehiculos','POST',{vehiculo_id:model.id,patente:'FICTICIO-00'},201);
 const base={vehiculo_cliente_id:v.id,tipo:'reparacion',motivo:'Prueba de taller',mano_obra:20,costo_estimado:40};
 const o=await api('/ordenes','POST',base,201), p='/ordenes/'+o.id;
 console.log('OK: alta de cliente, modelo, vehículo y orden');
 const cat=await api('/clasificaciones/categorias','POST',{nombre:'Insumos demo'},201);
 const marca=await api('/clasificaciones/marcas','POST',{nombre:'Marca demo'},201);
 const prod=await api('/productos','POST',{codigo:'DEMO-1',nombre:'Repuesto ficticio',categoria_id:cat.id,marca_id:marca.id,precio:10,stock:4},201);
 const edited=await api("/productos/"+prod.id,"PUT",{codigo:"DEMO-1",nombre:"Repuesto editado",categoria_id:cat.id,marca_id:marca.id,precio:12}); assert.equal(edited.nombre,"Repuesto editado");assert.equal(Number(edited.precio),12);assert.equal(edited.stock,4);console.log("OK: editar producto conserva stock");
 const imagen = new Blob([await sharp({create:{width:16,height:16,channels:3,background:'orange'}}).png().toBuffer()], {type:'image/png'});
 const foto=new FormData();
 foto.set('_csrf',csrf);
 foto.set('descripcion','Imagen sintética');
 foto.set('foto',imagen,'demo.png');
 r=await req('/admin/api'+p+'/fotos',{method:'POST',body:foto});const j=await r.json();assert.equal(r.status,201,JSON.stringify(j));
 const fotoPrivada = '/admin/api'+p+'/fotos/'+j.datos.id+'/imagen';
 const fotoProducto = new FormData();
 fotoProducto.set('_csrf',csrf);
 fotoProducto.set('imagen',imagen,'demo.png');
 r=await req('/admin/api/imagenes',{method:'POST',body:fotoProducto});
 assert.equal(r.status,201);
 const {datos:{imagen: rutaProducto}} = await r.json();

 const comprobarWebp = async ruta => {
     const foto = await req(ruta);
     assert.equal(foto.status,200);
     assert.equal((await sharp(Buffer.from(await foto.arrayBuffer())).metadata()).format,'webp');
 };
 await comprobarWebp(fotoPrivada);
 await comprobarWebp(rutaProducto);
 await detener();
 await iniciar();
 await comprobarWebp(fotoPrivada);
 await comprobarWebp(rutaProducto);
 const guardada = fs.readdirSync(path.join(almacenamiento,'reparaciones'))[0];
 assert.ok(guardada);
 assert.equal((await req('/imgs/productos/'+guardada)).status,404);
 console.log('OK: fotos públicas y privadas sobreviven el reinicio; evidencia fuera del directorio público');
 await api(p+'/repuestos','POST',{producto_id:prod.id,cantidad:2},201);
 const stock=async()=> (await db.query('select stock from productos where id=$1',[prod.id])).rows[0].stock;
 assert.equal(await stock(),2);
 const line=(await db.query('select id from orden_repuestos where orden_id=$1',[o.id])).rows[0];
 await api(p+'/repuestos/'+line.id+'/devolver','POST',{motivo:'Devolución ficticia'});assert.equal(await stock(),4);
 console.log('OK: stock 4 → 2 → 4, alta y devolución');
 await api(p+'/estado','PATCH',{estado:'diagnostico'});
 await api(p+'/estado','PATCH',{estado:'en_proceso'});
 await api(p,'PUT',{...base,progreso:80,trabajo_realizado:'Prueba hecha'});
 const lista = await api(p+'/estado','PATCH',{estado:'listo'});
 assert.equal(lista.progreso,100);
 assert.ok(lista.fecha_finalizacion);
 const entregada = await api(p+'/estado','PATCH',{estado:'entregado'});
 assert.equal(entregada.estado,'entregado');
 assert.equal(entregada.fecha_finalizacion,lista.fecha_finalizacion);
 console.log('OK: orden avanzó hasta entregado');
 const o2=await api('/ordenes','POST',base,201), pp='/ordenes/'+o2.id;
 await api(pp+'/repuestos','POST',{producto_id:prod.id,cantidad:1},201);
 assert.equal(await stock(),3);
 const cancelada=await api(pp+'/estado','PATCH',{estado:'cancelado',observaciones:'Solicitud cancelada'});
 assert.equal(cancelada.estado,'cancelado');
 assert.equal(await stock(),3);
 await api(pp+'/repuestos','POST',{producto_id:prod.id,cantidad:1},409);
 const {repuestos:[pendiente]}=await api(pp+'/repuestos');
 const devolucion = pp+'/repuestos/'+pendiente.id+'/devolver';
 await api(devolucion,'POST',{motivo:'Volvió físicamente al depósito'});
 assert.equal(await stock(),4);
 await api(devolucion,'POST',{motivo:'Segundo intento'},404);
 assert.equal(await stock(),4);
 const historial = await db.query("SELECT tipo, cantidad FROM movimientos_stock WHERE orden_id=$1 ORDER BY id",[o2.id]);
 assert.deepEqual(historial.rows,[{tipo:'salida',cantidad:1},{tipo:'devolucion',cantidad:1}]);
 console.log('OK: cancelación sin reposición automática y devolución posterior trazable, una sola vez');
 r=await req('/logout',{method:'POST',body:new URLSearchParams({_csrf:csrf})});assert.equal(r.status,302);
 r = await req(fotoPrivada);
 assert.equal(r.status,302);
 assert.equal(r.headers.get('location'),'/login');
 console.log('OK: logout y acceso autenticado a evidencia');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await detener();await db.end();fs.rmSync(almacenamiento,{recursive:true,force:true});});
