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
    assert.match(vacio, /Por ahora no hay repuestos publicados/);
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
    console.log('OK: inicio público sin sesión, filtros, privacidad del inventario y selección a presupuesto sin pagos');
};
