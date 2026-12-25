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
            DB_NAME: database, DB_PASSWORD: password, DB_SSL:'false', DB_SSL_CA_FILE:'', PORT: String(puertoApp), HOST: host,
            SESSION_SECRET: secret, NODE_ENV: 'production', TRUST_PROXY: 'loopback',
            STORAGE_DIR: almacenamiento, WHATSAPP_NUMBER: '5491100000000' },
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
 const migracion=fs.readFileSync('database/migrations/001_operaciones_taller.sql','utf8');
 await db.query(`DROP VIEW suscripciones_vigencia; DROP INDEX pagos_operacion_idx;
    ALTER TABLE pagos DROP COLUMN operacion_id, DROP COLUMN anulado_en, DROP COLUMN anulado_por, DROP COLUMN motivo_anulacion,
        DROP COLUMN suscripcion_id, DROP COLUMN periodo_desde, DROP COLUMN periodo_hasta;
    ALTER TABLE planes DROP COLUMN publicado, DROP COLUMN orden_publico;
    ALTER TABLE suscripciones DROP COLUMN cliente_id, DROP COLUMN mensual, ALTER COLUMN vehiculo_cliente_id SET NOT NULL`);
 await db.query(migracion);
 await db.query(migracion);
 console.log('OK: migración de pagos aplicada y repetible');
 const migracionPortal = fs.readFileSync('database/migrations/002_portal_clientes.sql','utf8');
 await db.query(`DROP TABLE notas_cliente_orden; ALTER TABLE respuestas DROP COLUMN visible_cliente;
     ALTER TABLE usuarios DROP COLUMN cliente_id, DROP COLUMN clave_temporal, DROP COLUMN version_credenciales`);
 await db.query(migracionPortal);
 await db.query(migracionPortal);
 console.log('OK: migración de portal aplicable a esquema anterior y repetible');
 const migracionCobros=fs.readFileSync('database/migrations/003_cobros_y_ventas.sql','utf8');
 await db.query(`DROP TABLE pago_productos; DROP INDEX IF EXISTS pagos_creado_en_idx,pagos_orden_vigente_idx;
     ALTER TABLE pagos ALTER COLUMN orden_id SET NOT NULL, DROP COLUMN monto_entregado, DROP COLUMN tipo_tarjeta`);
 await db.query(migracionCobros);
 await db.query(migracionCobros);
 console.log('OK: migración de cobros y ventas aplicable y repetible');
 await require('./presupuestos-vistos.cjs').migrar(db);
 await db.query(fs.readFileSync('database/migrations/007_cuenta_recuperacion.sql','utf8'));
 await db.query("insert into usuarios(nombre,usuario,email,password_hash,rol) values('Admin ficticio','demo_admin','demo@example.invalid',$1,'admin')",[await bcrypt.hash('ficticio-no-usar-2026',10)]);
 await db.query('ALTER TABLE productos DROP COLUMN visibilidad');
 const {rows:[anterior]}=await db.query(`WITH categoria AS (
     INSERT INTO categorias(nombre) VALUES ('Inventario previo') RETURNING id
 ), marca AS (
     INSERT INTO marcas(nombre) VALUES ('Marca previa') RETURNING id
 )
 INSERT INTO productos(codigo,nombre,categoria_id,marca_id,precio,stock)
 SELECT 'HIST-008','Repuesto previo',categoria.id,marca.id,123.45,7 FROM categoria,marca
 RETURNING id,precio,stock`);
 const {rows:[susAnterior]}=await db.query(`WITH c AS (
    INSERT INTO clientes(nombre) VALUES ('Ficha antigua de prueba') RETURNING id
 ), m AS (
    INSERT INTO vehiculos(marca,modelo,tipo) VALUES ('Modelo de migración','Temporal','auto') RETURNING id
 ), v AS (
    INSERT INTO vehiculos_clientes(cliente_id,vehiculo_id,patente)
        SELECT c.id,m.id,'AB999DC' FROM c,m RETURNING id
 ), p AS (
    INSERT INTO planes(nombre,precio_mensual) VALUES ('Plan previo a la migración',15) RETURNING id
 )
 INSERT INTO suscripciones(vehiculo_cliente_id,plan_id,precio_mensual,estado,fecha_inicio,fecha_vencimiento)
    SELECT v.id,p.id,15,'activa','2020-01-01','2099-01-01' FROM v,p RETURNING id,vehiculo_cliente_id,plan_id`);
 await iniciar();
 const {rows:[susMigrada]}=await db.query(`SELECT s.cliente_id, v.cliente_id AS dueño, s.mensual, s.estado,
    s.precio_mensual::text, p.publicado FROM suscripciones s JOIN vehiculos_clientes v ON v.id=s.vehiculo_cliente_id
    JOIN planes p ON p.id=s.plan_id WHERE s.id=$1`,[susAnterior.id]);
 assert.deepEqual(susMigrada,{cliente_id:susMigrada.dueño,dueño:susMigrada.dueño,mensual:false,estado:'activa',precio_mensual:'15.00',publicado:false});
 const {rows:[susRollback]}=await db.query(`INSERT INTO suscripciones(vehiculo_cliente_id,plan_id,precio_mensual,fecha_inicio,fecha_vencimiento)
    VALUES($1,$2,15,'2020-01-01','2099-01-01') RETURNING id,cliente_id,mensual`,[susAnterior.vehiculo_cliente_id,susAnterior.plan_id]);
 assert.equal(susRollback.cliente_id,susMigrada.dueño);
 assert.equal(susRollback.mensual,false);
 console.log('OK: versión anterior puede insertar suscripciones después de la migración');
 await detener();
 await db.query('DROP TRIGGER suscripcion_completar_cliente ON suscripciones');
 await iniciar();
 assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgrelid='suscripciones'::regclass AND tgname='suscripcion_completar_cliente'")).rows[0].n,1);
 console.log('OK: migración 011 compatible con instalaciones que ya tenían la 010');
 await db.query('DELETE FROM suscripciones WHERE id=ANY($1::int[])',[[susAnterior.id,susRollback.id]]);
 await db.query('DELETE FROM planes WHERE id=$1',[susAnterior.plan_id]);
 const {rows:[modeloAnterior]}=await db.query('DELETE FROM vehiculos_clientes WHERE id=$1 RETURNING vehiculo_id,cliente_id',[susAnterior.vehiculo_cliente_id]);
 await db.query('DELETE FROM vehiculos WHERE id=$1',[modeloAnterior.vehiculo_id]);
 await db.query('DELETE FROM clientes WHERE id=$1',[modeloAnterior.cliente_id]);
 console.log('OK: suscripciones previas conservadas y planes previos no publicados automáticamente');
 const {rows:[columnaVidriera]} = await db.query("SELECT column_default FROM information_schema.columns WHERE table_name='productos' AND column_name='visibilidad'");
 assert.match(columnaVidriera.column_default,/interna/);
 const {rows:[migrado]}=await db.query('SELECT id,precio,stock,visibilidad FROM productos WHERE id=$1',[anterior.id]);
 assert.deepEqual(migrado,{...anterior,visibilidad:'interna'});
 console.log('OK: arranque aplica la migración de vidriera sobre un esquema anterior');
 let r;
 async function login(identificador,password,destino) {
     cookie=undefined;
     const pagina=await req('/login');
     assert.equal(pagina.status,200);
     const token=(await pagina.text()).match(/name="_csrf" value="([^"]+)/)[1];
     const envio=await req('/login',{method:'POST',body:new URLSearchParams({_csrf:token,identificador,password})});
     assert.equal(envio.status,302);
     assert.equal(envio.headers.get('location'),destino);
 }
 async function form(ruta,datos,expected=303) {
     const datosForm=new URLSearchParams({_csrf:csrf});
     for (const [key,value] of Object.entries(datos)) {
         for(const v of [value].flat()) datosForm.append(key,v);
     }
     const re=await req(ruta,{method:'POST',body:datosForm});
     const html=await re.text();
     assert.equal(re.status,expected,ruta+' '+html.slice(0,1200));
     return html;
 }
 await login('demo_admin','ficticio-no-usar-2026','/admin');
 for(const p of ['/admin','/admin/productos','/admin/presupuestos','/admin/clientes','/admin/ordenes']){r=await req(p);assert.equal(r.status,200,p);const h=await r.text();if(p==='/admin/ordenes')csrf=h.match(/name="csrf-token" content="([^"]+)/)[1];}
 console.log('OK: login de admin y cinco pantallas administrativas');
 const c=await api('/clientes','POST',{tipo:'particular',nombre:'Cliente ficticio'},201);
 const model=await api('/modelos-vehiculos','POST',{marca:'Marca ficticia',modelo:'Modelo ficticio',tipo:'auto'},201);
 const v=await api('/clientes/'+c.id+'/vehiculos','POST',{vehiculo_id:model.id,patente:'FICTICIO-00'},201);
 const base={vehiculo_cliente_id:v.id,tipo:'reparacion',motivo:'Prueba de taller',mano_obra:20,costo_estimado:40};
 const o=await api('/ordenes','POST',base,201), p='/ordenes/'+o.id;
 console.log('OK: alta de cliente, modelo, vehículo y orden');
 const clientesHtml=await (await req('/admin/clientes')).text();
 assert.doesNotMatch(clientesHtml,/name="(?:contacto|horas_uso)"/);
 assert.match(clientesHtml,/name="kilometraje"/);
 assert.equal(c.contacto,null);
 assert.equal(v.horas_uso,null);
 await db.query("UPDATE clientes SET contacto='Dato histórico' WHERE id=$1",[c.id]);
 await db.query("UPDATE vehiculos_clientes SET horas_uso=8 WHERE id=$1",[v.id]);
 const ficha=await api('/clientes/'+c.id,'PUT',{tipo:'particular',nombre:'Cliente ficticio',telefono:'0001'});
 const unidad=await api('/vehiculos-clientes/'+v.id,'PUT',{vehiculo_id:model.id,patente:'FICTICIO-00',kilometraje:50001});
 assert.equal(ficha.contacto,'Dato histórico');
 assert.equal(ficha.telefono,'0001');
 assert.equal(Number(unidad.horas_uso),8);
 assert.equal(unidad.kilometraje,50001);
 console.log('OK: alta sin campos retirados y edición conserva contacto y horas históricos');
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
 // Aprobar los flujos de cada módulo por las mismas rutas de los formularios.
 for(const vista of ['vehiculos','pagos','planes','suscripciones','asistencias','configuracion','notificaciones','presupuestos/nuevo','movimientos'])
     assert.equal((await req('/admin/'+vista)).status,200,vista);
 await form('/admin/vehiculos',{marca:'Demo',modelo:'Tractor local',tipo:'tractor'});
 const tractor=(await db.query("SELECT id FROM vehiculos WHERE modelo='Tractor local'")).rows[0].id;
 await form('/admin/vehiculos/'+tractor,{marca:'Demo',modelo:'Excavadora local',tipo:'excavadora'});
 assert.match(await (await req('/admin/vehiculos')).text(),/Excavadora local/);
 const cobro={orden_id:o.id,monto:'10.50',metodo:'efectivo',operacion_id:randomUUID()};
 await form('/admin/pagos',cobro);
 await form('/admin/pagos',cobro);
 await form('/admin/pagos',{...cobro,monto:'50',metodo:'transferencia',operacion_id:randomUUID()},409);
 const {rows:[saldo]}=await db.query('SELECT count(*)::int n,SUM(monto)::text total FROM pagos WHERE orden_id=$1',[o.id]);
 assert.deepEqual(saldo,{n:1,total:'10.50'});
 const pago=(await db.query('SELECT id FROM pagos WHERE orden_id=$1',[o.id])).rows[0].id;
 await form('/admin/pagos/'+pago+'/anular',{motivo:'Registro de prueba corregido'});
 await form('/admin/pagos/'+pago+'/anular',{motivo:'Reintento'},409);
 await form('/admin/pagos',{...cobro,monto:'50,00',operacion_id:randomUUID()});
 const neto=(await db.query('SELECT SUM(monto)::text AS total FROM pagos WHERE orden_id=$1 AND anulado_en IS NULL',[o.id])).rows[0].total;
 assert.equal(neto,'40.00');
 const recibido=(await db.query('SELECT monto_entregado::text FROM pagos WHERE orden_id=$1 AND anulado_en IS NULL',[o.id])).rows[0].monto_entregado;
 assert.equal(recibido,'50.00');
 assert.equal((await req('/admin/pagos/productos?q=demo-1')).status,200);
 const resultados=await (await req('/admin/pagos/productos?q=editado')).json();
 assert.equal(resultados.productos[0].id,prod.id);
 const venta={orden_id:'',producto_id:prod.id,cantidad:1,monto:'12,00',metodo:'tarjeta',tipo_tarjeta:'credito',operacion_id:randomUUID()};
 assert.equal(await stock(),4);
 await form('/admin/pagos',{...venta,cantidad:5,operacion_id:randomUUID()},409);
 await form('/admin/pagos',{...venta,monto:'11,99',operacion_id:randomUUID()},409);
 await form('/admin/pagos',{...venta,monto:'15,00',operacion_id:randomUUID()},409);
 await form('/admin/pagos',{...venta,tipo_tarjeta:'',operacion_id:randomUUID()},400);
 assert.equal(await stock(),4);
 await form('/admin/pagos',venta);
 await form('/admin/pagos',venta);
 assert.equal(await stock(),3);
 await form('/admin/pagos',{...venta,cantidad:2},409);
 const retail=(await db.query(`SELECT p.id,p.monto::text,p.tipo_tarjeta,p.orden_id,l.codigo,l.cantidad
     FROM pagos p JOIN pago_productos l ON l.pago_id=p.id WHERE p.operacion_id=$1`,[venta.operacion_id])).rows[0];
 assert.deepEqual({...retail,id:undefined},{id:undefined,monto:'12.00',tipo_tarjeta:'credito',orden_id:null,codigo:'DEMO-1',cantidad:1});
 const hoy=(await db.query("SELECT TO_CHAR(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires','YYYY-MM-DD') hoy")).rows[0].hoy;
 const caja=await (await req('/admin/pagos?desde='+hoy+'&hasta='+hoy)).text();
 assert.match(caja,/Facturación del día/);
 assert.match(caja,/Total facturado/);
 assert.match(caja,/52,00/);
 assert.match(caja,/Transferencia/);
 assert.match(await (await req('/admin/pagos?desde=2000-01-01&hasta=2000-01-02')).text(),/No hay cobros registrados/);
 assert.equal((await req('/admin/pagos?desde=2099-01-01&hasta=2000-01-02')).status,400);
 await form('/admin/pagos/'+retail.id+'/anular',{motivo:'Mercadería devuelta',devolver_stock:'1'});
 assert.equal(await stock(),4);
 await form('/admin/pagos/'+retail.id+'/anular',{motivo:'Duplicado',devolver_stock:'1'},409);
 assert.equal(await stock(),4);
 console.log('OK: venta de mostrador, límites, vuelto, fechas, anulación y stock auditado');


 await form('/admin/planes',{nombre:'Plan demo',precio_mensual:'18.25',cobertura_km:'25'});
 const plan=(await db.query("SELECT id FROM planes WHERE nombre='Plan demo'")).rows[0].id;
 const sus={vehiculo_cliente_id:v.id,plan_id:plan,fecha_inicio:'2020-01-01',fecha_vencimiento:'2099-12-31'};
 await form('/admin/suscripciones',sus);
 const susId=(await db.query('SELECT max(id) AS id FROM suscripciones')).rows[0].id;
 await form('/admin/suscripciones/'+susId+'/estado',{estado:'activa'});
 await form('/admin/suscripciones',sus);
 const sus2=(await db.query('SELECT max(id) AS id FROM suscripciones')).rows[0].id;
 await form('/admin/suscripciones/'+sus2+'/estado',{estado:'activa'},409);
 await form('/admin/planes/'+plan,{nombre:'Plan demo',precio_mensual:25,activo:'true'});
 const precio=(await db.query('SELECT precio_mensual FROM suscripciones WHERE id=$1',[susId])).rows[0].precio_mensual;
 assert.equal(precio,'18.25');
 await form('/admin/configuracion/tecnicos',{nombre:'Técnico ficticio',usuario:'tech_demo',email:'tech@example.invalid',password:'clave-ficticia-tec-2026'});
 const tecnico=(await db.query("SELECT id FROM usuarios WHERE usuario='tech_demo'")).rows[0].id;
 const asignada=await api('/ordenes','POST',{...base,tecnico_id:tecnico},201);
 const {rows:[sinUnidad]}=await db.query("INSERT INTO clientes(nombre,documento) VALUES ('Íñigo sin unidad','20-12345678-3') RETURNING id");
 await db.query("INSERT INTO usuarios(nombre,usuario,email,password_hash,rol,cliente_id) VALUES ('Íñigo sin unidad','demo_sin_unidad','sin-unidad@example.invalid','no-login','cliente',$1)",[sinUnidad.id]);
 const datosAsistencia={vehiculo_cliente_id:v.id,tipo:'grua',ubicacion:'Lugar ficticio'};
 const errorAsistencia=await form('/admin/asistencias',{...datosAsistencia,cliente_id:sinUnidad.id},409);
 assert.match(errorAsistencia,/no pertenece al cliente seleccionado/);
 assert.match(errorAsistencia,/Íñigo sin unidad · demo_sin_unidad · 20-12345678-3/);
 await form('/admin/asistencias',{cliente_id:sinUnidad.id,tipo:'grua',ubicacion:'Prueba inválida'},400);
 await form('/admin/asistencias',{...datosAsistencia,cliente_id:c.id});
 if (process.env.ROMA_TEST_BROWSER === '1') await require('./asistencia-selector.cjs')({origin,cliente:c.id,unidad:v.id,sinUnidad:sinUnidad.id});
 const asistencia=(await db.query('SELECT id,suscripcion_id FROM asistencias ORDER BY id DESC LIMIT 1')).rows[0];
 assert.equal(asistencia.suscripcion_id,susId);
 await form('/admin/asistencias/'+asistencia.id+'/asignar',{tecnico_id:tecnico});
 await form('/admin/presupuestos/nuevo',{cliente_id:c.id,orden_id:asignada.id,codigo:['DEMO-1',''],cantidad:['1','']});
 const presupuesto=(await db.query('SELECT id,cliente_id,orden_id FROM presupuestos ORDER BY id DESC LIMIT 1')).rows[0];
 assert.equal(presupuesto.cliente_id,c.id);
 assert.equal(presupuesto.orden_id,asignada.id);
 const detalle=await api('/presupuestos/'+presupuesto.id);
 assert.equal(detalle.presupuesto.tipo_cliente,'taller');
 assert.equal(detalle.presupuesto.cliente,'Cliente ficticio');
 await api('/presupuestos/'+presupuesto.id+'/revision','PATCH',{productos:[{producto_id:prod.id,cantidad_confirmada:1,precio_confirmado:'12.00'}]});
 await api('/presupuestos/'+presupuesto.id+'/respuesta','POST',{mensaje:'Solo registro interno.'},201);
 await api('/presupuestos/'+presupuesto.id+'/estado','PATCH',{estado:'listo'});
 await api('/presupuestos/'+presupuesto.id+'/estado','PATCH',{estado:'finalizado'});
 assert.equal(await stock(),4);
 await api('/inventario/'+prod.id,'POST',{tipo:'entrada',cantidad:1});
 await api('/inventario/'+prod.id,'PUT',{cantidad:4,stock_visto:4},409);
 assert.equal(await stock(),5);
 await api('/inventario/'+prod.id,'PUT',{cantidad:4,stock_visto:5});
 assert.equal(await stock(),4);
 assert.match(await (await req('/admin/movimientos?producto='+prod.id)).text(),/Repuesto editado/);
 for (const vista of ['pagos','planes','suscripciones','asistencias','configuracion','presupuestos/nuevo'])
     assert.equal((await req('/admin/'+vista)).status,200,vista);
 console.log('OK: modelos, cobro idempotente, planes, vigencia, asistencia y presupuesto interno de punta a punta');
 await require('./suscripciones-mensuales.cjs')({db,req,form,hoy});

 const adminCookie=cookie, adminCsrf=csrf;
 await login('tech_demo','clave-ficticia-tec-2026','/tecnico');
 const techPagina=await req('/tecnico');
 assert.equal(techPagina.status,200);
 const techHtml=await techPagina.text();
 csrf=techHtml.match(/name="_csrf" value="([^"]+)/)[1];
 assert.match(techHtml,new RegExp('TR-'+asignada.id));
 assert.doesNotMatch(techHtml,new RegExp('TR-'+o.id+' ·'));
 assert.equal((await req('/admin/pagos')).status,403);
 assert.equal((await req('/tecnico/pagos')).status,200);
 const cajaTecnico=await (await req('/tecnico/pagos')).text();
 assert.doesNotMatch(cajaTecnico,/Mercadería devuelta/);
 assert.doesNotMatch(cajaTecnico,/52,00/);
 assert.match(cajaTecnico,/únicamente los cobros que registraste/);
 await form('/tecnico/pagos',{...cobro,operacion_id:randomUUID()},404);
 assert.equal((await req('/tecnico/pagos/productos?q=DEMO-1')).status,200);

 await require('./presupuestos-vistos.cjs').probar({db,req,csrf,asignada,cliente:c,tecnico});
 await form('/tecnico/ordenes/'+o.id,{progreso:20},404);
 await form('/tecnico/ordenes/'+asignada.id,{progreso:35,diagnostico:'Diagnóstico de prueba'});
 assert.equal((await db.query('SELECT progreso FROM ordenes_trabajo WHERE id=$1',[asignada.id])).rows[0].progreso,35);
 for(const estado of ['en_camino','en_servicio','finalizado'])
     await form('/tecnico/asistencias/'+asistencia.id,{estado});
 const aviso=(await db.query('SELECT id FROM notificaciones WHERE usuario_id=$1 ORDER BY id LIMIT 1',[tecnico])).rows[0];
 await form('/tecnico/notificaciones/'+aviso.id+'/leer',{});
 assert.equal((await db.query('SELECT leida FROM notificaciones WHERE id=$1',[aviso.id])).rows[0].leida,true);
 const techCookie=cookie;
 cookie=adminCookie; csrf=adminCsrf;
 await form('/admin/configuracion/tecnicos/'+tecnico,{activo:'false'});
 cookie=techCookie;
 assert.equal((await req('/tecnico')).status,302);
 cookie=adminCookie;
 console.log('OK: técnico solo opera sus asignaciones, recibe avisos y pierde acceso al desactivarlo');
 await require('./portal.cjs')({ origin, db, cliente:c, vehiculo:v, orden:asignada, presupuesto, producto:prod, fotoPrivada });
 await require('./publico.cjs')({origin,db});
 if (process.env.ROMA_TEST_BROWSER === '1') {
     await require('./publico-navegador.cjs')({origin,db});
     await detener();
     await iniciar();
     await require('./diseno-roma.cjs')({origin,db,orden:asignada});
     // Las suites comparten loopback; reiniciar aísla el contador de intentos de login en memoria.
     await detener();
     await iniciar();
     const ordenCancelada = await api('/ordenes','POST',base,201);
     await api('/ordenes/'+ordenCancelada.id+'/repuestos','POST',{producto_id:prod.id,cantidad:1},201);
     await api('/ordenes/'+ordenCancelada.id+'/estado','PATCH',{estado:'cancelado',observaciones:'Cancelación para prueba en navegador'});
     const { repuestos: [repuestoCancelado] } = await api('/ordenes/'+ordenCancelada.id+'/repuestos');
     const productoPresupuesto=await api('/productos','POST',{codigo:'PRES-5',nombre:'Cinco unidades de prueba',categoria_id:cat.id,marca_id:marca.id,precio:20,stock:5},201);
     await require('./navegador.cjs')({ origin, cliente:c, orden:asignada, ordenCancelada, repuestoCancelado, producto:prod, productoPresupuesto, db });
     assert.equal((await db.query('SELECT stock FROM productos WHERE id=$1',[productoPresupuesto.id])).rows[0].stock,5);
     await require('./cobros-ui.cjs')({ origin, producto:prod, db });
 }
 await require('./orden-estimacion.cjs')({api,req,csrf,db,cliente:c,vehiculo:v,producto:prod});
 await require('./registro.cjs')({origin,db,req,csrf,cliente:c});
 r=await req('/logout',{method:'POST',body:new URLSearchParams({_csrf:csrf})});assert.equal(r.status,302);
 r = await req(fotoPrivada);
 assert.equal(r.status,302);
 assert.equal(r.headers.get('location'),'/login');
 console.log('OK: logout y acceso autenticado a evidencia');
 if (process.env.ROMA_TEST_RESTORE_PORT) {
     await detener();
     await require('./respaldo.cjs')({ db, host, port, user, database, password, almacenamiento });
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await detener();await db.end();fs.rmSync(almacenamiento,{recursive:true,force:true});});
