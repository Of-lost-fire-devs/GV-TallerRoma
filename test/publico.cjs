const assert = require('node:assert/strict');

module.exports = async ({origin, db}) => {
    const pagina = async ruta => {
        const r = await fetch(origin + ruta, {redirect:'manual'});
        assert.equal(r.status, 200, ruta);
        assert.equal(r.headers.get('set-cookie'), null, 'Las visitas públicas no deben abrir una sesión.');
        return r.text();
    };
    const vacio = await pagina('/');
    assert.match(vacio, /BIENVENIDO A TALLER ROMA/);
    assert.match(vacio, /href="\/login">Iniciar sesión/);
    assert.doesNotMatch(vacio, /Mi cuenta:/);
    assert.match(vacio, /Todavía no hay repuestos destacados/);
    const {rows:[marca]} = await db.query("INSERT INTO marcas (nombre) VALUES ('Marca Vidriera') RETURNING id");
    const {rows:[categoria]} = await db.query("INSERT INTO categorias (nombre) VALUES ('Categoría Vidriera') RETURNING id");
    await db.query(`INSERT INTO productos (codigo,nombre,descripcion,categoria_id,marca_id,precio,stock,activo,imagen)
        VALUES ('VID-1','Bujía de prueba','<b>visible como texto</b>',$1,$2,987654.32,123456,true,'https://example.invalid/privada.webp'),
        ('VID-2','Filtro de prueba',null,$1,$2,25,1,true,null),('VID-3','Correa de prueba',null,$1,$2,25,1,true,null),
        ('VID-4','Rodamiento de prueba',null,$1,$2,25,1,true,null),
        ('VID-INACTIVO','NO MOSTRAR INACTIVO',null,$1,$2,25,1,false,null),
        ('VID-PRIVADO','NO MOSTRAR PRIVADO',null,$1,$2,25,1,true,null)`, [categoria.id,marca.id]);
    await db.query(`WITH v AS (INSERT INTO vehiculos(marca,modelo,tipo) VALUES ('Fábrica Test','Modelo Uno','auto') RETURNING id)
        INSERT INTO compatibilidades(producto_id,vehiculo_id,desde,hasta)
        SELECT p.id,v.id,2013,2017 FROM v,productos p WHERE p.codigo='VID-1'`);
    assert.doesNotMatch(await pagina('/catalogo'), /Bujía de prueba/);
    await db.query("UPDATE productos SET visibilidad='destacado' WHERE codigo IN ('VID-1','VID-2','VID-3','VID-4','VID-INACTIVO')");
    assert.match(await pagina('/'), /Repuestos destacados[\s\S]*Bujía de prueba/);
    assert.match(await pagina('/servicios'), /Diagnóstico y reparación/);
    assert.match(await pagina('/contacto'), /https:\/\/wa\.me\/5491100000000/);
    const contenido = await pagina('/catalogo');
    assert.match(contenido, /Bujía de prueba/);
    assert.match(contenido, /&lt;b&gt;visible como texto&lt;\/b&gt;/);
    assert.doesNotMatch(contenido, /NO MOSTRAR|987654|123456|example.invalid/);
    const filtrado = await pagina('/catalogo?q=bujia&vehiculo=fabrica+test+modelo+uno&anio=2015');
    assert.match(filtrado, /Bujía de prueba/);
    assert.doesNotMatch(filtrado, /Filtro de prueba/);
    assert.match(await pagina('/catalogo?vehiculo=modelo+uno&anio=2020'), /No encontramos repuestos/);
    const revision = await pagina('/presupuesto?repuesto=VID-2&repuesto=VID-1&repuesto=VID-PRIVADO&repuesto=VID-INACTIVO&repuesto=VID-2');
    assert.match(revision, /Filtro de prueba[\s\S]*Bujía de prueba/);
    assert.doesNotMatch(revision, /NO MOSTRAR/);

    let cookie;
    const req = async (ruta,opt={}) => {
        const r = await fetch(origin+ruta,{redirect:'manual',...opt,headers:{'X-Forwarded-Proto':'https',...(cookie?{cookie}:{})}});
        cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
        return r;
    };
    const login = await req('/login?repuesto=VID-2&repuesto=VID-1');
    const html = await login.text();
    assert.equal(login.status,200);
    assert.match(html,/type="hidden" name="repuesto" value="VID-2"/);
    const token = html.match(/name="_csrf" value="([^"]+)/)[1];
    const before = (await db.query('SELECT count(*)::int n FROM presupuestos')).rows[0].n;
    const r = await req('/login',{method:'POST',body:new URLSearchParams([['_csrf',token],
        ['identificador','cliente_demo'],['password','clave-final-navegador-portal-2026'],
        ['repuesto','VID-2'],['repuesto','VID-1'],['repuesto','VID-PRIVADO']])});
    const destino = '/cliente/presupuestos/nuevo?repuesto=VID-2&repuesto=VID-1';
    assert.equal(r.headers.get('location'),destino);
    const inicioCliente = await (await req('/')).text();
    assert.match(inicioCliente,/Mi cuenta: cliente_demo/);
    assert.match(inicioCliente,/href="\/cliente">Seguir mi vehículo/);
    assert.match(await (await req('/cliente')).text(),/href="\/" class="portal-boton">Volver al inicio/);
    assert.match(await (await req('/mi-cuenta')).text(),/href="\/">Volver al inicio/);
    const presupuestoCliente = await (await req('/presupuesto?repuesto=VID-2&repuesto=VID-1')).text();
    assert.match(presupuestoCliente,/href="\/cliente\/presupuestos\/nuevo\?repuesto=VID-2&amp;repuesto=VID-1"/);
    assert.doesNotMatch(presupuestoCliente,/Crear cuenta/);
    const form = await req(destino);
    const vista = await form.text();
    assert.match(vista,/input name="codigo"[^>]+value="VID-2"/);
    assert.match(vista,/input name="codigo"[^>]+value="VID-1"/);
    assert.equal((await db.query('SELECT count(*)::int n FROM presupuestos')).rows[0].n,before);
    const _csrf = vista.match(/name="_csrf" value="([^"]+)/)[1];
    const envio = await req('/cliente/presupuestos/nuevo',{method:'POST',body:new URLSearchParams([
        ['_csrf',_csrf],['codigo','VID-2'],['cantidad','1'],['codigo','VID-1'],['cantidad','2'],
        ['mensaje','Solicitud desde la vidriera, prueba local']])});
    assert.equal(envio.status,303);
    assert.match(envio.headers.get('location'),/^\/cliente\/presupuestos\/\d+\?guardado=1$/);
    assert.equal((await db.query('SELECT count(*)::int n FROM presupuestos')).rows[0].n,before+1);
    await db.query("UPDATE productos SET activo=false WHERE codigo='VID-1'");
    assert.doesNotMatch(await pagina('/catalogo'),/Bujía de prueba/);
    await db.query("UPDATE productos SET activo=true WHERE codigo='VID-1'");
    assert.equal((await req('/admin/productos/vidriera')).status,403);
    assert.equal((await req('/admin/productos/vidriera/1',{method:'POST',
        body:new URLSearchParams({_csrf,visibilidad:'destacado'})})).status,403);
    cookie = undefined;
    const tokenAdmin = (await (await req('/login')).text()).match(/name="_csrf" value="([^"]+)/)[1];
    const loginAdmin = await req('/login',{method:'POST',body:new URLSearchParams({
        _csrf:tokenAdmin,identificador:'demo_admin',password:'ficticio-no-usar-2026'})});
    assert.equal(loginAdmin.headers.get('location'),'/admin');
    const inicioAdmin = await (await req('/')).text();
    assert.match(inicioAdmin,/BIENVENIDO A TALLER ROMA/);
    assert.match(inicioAdmin,/Mi cuenta: demo_admin/);
    assert.match(inicioAdmin,/<small>Administrador<\/small>/);
    assert.match(inicioAdmin,/href="\/admin">Ir al panel/);
    const contactoAdmin = await (await req('/contacto')).text();
    assert.match(contactoAdmin,/https:\/\/wa\.me\/5491100000000/);
    assert.doesNotMatch(contactoAdmin,/Iniciar sesión|Crear cuenta/);
    const vistaAdmin = await (await req('/admin/productos/vidriera')).text();
    const csrfAdmin = vistaAdmin.match(/name="_csrf" type="hidden" value="([^"]+)/)[1];
    const {rows:extras} = await db.query(`INSERT INTO productos(codigo,nombre,categoria_id,marca_id,precio,visibilidad)
        SELECT 'EXTRA-'||i,'Extra vidriera '||i,$1,$2,1,CASE WHEN i=5 THEN 'interna' ELSE 'destacado' END
        FROM generate_series(1,5) AS i RETURNING id,codigo`,[categoria.id,marca.id]);
    const guardar = (id, visibilidad, token = csrfAdmin) => req('/admin/productos/vidriera/'+id,{
        method:'POST',body:new URLSearchParams({_csrf:token,visibilidad})});
    const extra = extras.find(p=>p.codigo === 'EXTRA-5');
    assert.equal((await guardar(extra.id,'destacado','')).status,403);
    const lleno = await guardar(extra.id,'destacado');
    assert.equal(lleno.status,409);
    assert.match(await lleno.text(),/El carrusel está lleno/);
    assert.equal((await guardar(extras[0].id,'interna')).status,303);
    assert.equal((await guardar(extra.id,'destacado')).status,303);
    const cambiarEstado = activo => req('/admin/api/productos/'+extra.id+'/estado',{
        method:'PATCH',body:new URLSearchParams({_csrf:csrfAdmin,activo:String(activo)})});
    assert.equal((await cambiarEstado(false)).status,200);
    assert.equal((await guardar(extra.id,'destacado')).status,409);
    assert.equal((await cambiarEstado(true)).status,200);
    assert.doesNotMatch(await pagina('/catalogo'), /Extra vidriera 5/);
    await db.query("DELETE FROM productos WHERE codigo LIKE 'EXTRA-%'");
    const guardarLote = (cambios, token = csrfAdmin) => req('/admin/productos/vidriera',{
        method:'POST', body:new URLSearchParams({_csrf:token,cambios:JSON.stringify(cambios)})});
    const {rows:lote} = await db.query(`INSERT INTO productos(codigo,nombre,categoria_id,marca_id,precio)
        SELECT 'LOTE-'||i,'Lote '||i,$1,$2,1 FROM generate_series(1,10) i RETURNING id`,[categoria.id,marca.id]);
    const cambio = ({id},desde,visibilidad) => ({id,desde,visibilidad});
    const destacados = async () => (await db.query(
        "SELECT id FROM productos WHERE activo AND visibilidad='destacado' ORDER BY id")).rows;
    const originales = await destacados();
    assert.equal(originales.length,4);
    const cuatro = lote.slice(0,4).map(p=>cambio(p,'interna','destacado'));
    assert.equal((await guardarLote(cuatro,'')).status,403);
    assert.equal((await guardarLote(cuatro)).status,303);
    const ocho = await destacados();
    assert.equal(ocho.length,8);
    const nuevo = cambio(lote[4],'interna','destacado');
    const publicos = lote.slice(5).map(p=>cambio(p,'interna','catalogo'));
    assert.equal((await guardarLote([nuevo,...publicos])).status,409);
    assert.deepEqual(await destacados(),ocho);
    assert.doesNotMatch(await pagina('/catalogo'),/LOTE-10/);
    assert.equal((await guardarLote([nuevo,...publicos,cambio(lote[0],'destacado','catalogo')])).status,303);
    assert.equal((await destacados()).length,8);
    assert.match(await pagina('/catalogo?q=LOTE-10'),/LOTE-10/);
    assert.equal((await guardarLote([cambio(lote[1],'catalogo','interna')])).status,409);
    assert.equal((await guardarLote((await destacados()).map(p=>cambio(p,'destacado','catalogo')))).status,303);
    assert.equal((await destacados()).length,0);
    assert.equal((await guardarLote(originales.map(p=>cambio(p,'catalogo','destacado')))).status,303);
    await db.query("DELETE FROM productos WHERE codigo LIKE 'LOTE-%'");
    console.log('OK: guardado atómico de lote, 0 a 8 destacados, más de ocho en catálogo y rechazo de borrador desactualizado');
    console.log('OK: vidriera solo para admin, cupo de ocho y desactivar y reactivar no vuelve a publicar');
    console.log('OK: inicio público sin sesión, filtros, privacidad del inventario y selección a presupuesto sin pagos');
};
