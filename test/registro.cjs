const assert=require('node:assert/strict');
const bcrypt=require('bcrypt');

module.exports=async({origin,db,req,csrf,cliente})=>{
    const ruta='/admin/portal-clientes';
    const pendiente='persona_solicitante', password='demo-registro-2026';
    let cookie,csrfPublico;
    async function visita(path,values) {
        const r=await fetch(origin+path,{redirect:'manual',
            headers:{'X-Forwarded-Proto':'https',...(cookie?{cookie}:{})},
            method:values?'POST':'GET',body:values && new URLSearchParams({_csrf:csrfPublico,...values})});
        const nuevo=r.headers.get('set-cookie');
        if (nuevo) cookie=nuevo.split(';')[0];
        const html=await r.text();
        csrfPublico=html.match(/name="_csrf"[^>]* value="([^"]+)"/)?.[1] || csrfPublico;
        return {status:r.status,location:r.headers.get('location'),html};
    }
    const portalAdmin=(p,datos)=>req(ruta+p,{method:'POST',body:new URLSearchParams({_csrf:csrf,...datos})});
    const crear=(usuario,email)=>visita('/registro',{nombre:'Titular de prueba',usuario,email,password,repetir:password});
    const ficha=(await db.query("INSERT INTO clientes(nombre,email) VALUES('Titular conocido','contacto@example.invalid') RETURNING id")).rows[0];
    assert.match((await visita('/login')).html,/href="\/registro"/);
    assert.equal((await visita('/registro')).status,200);
    const datos={nombre:'Titular de prueba',usuario:pendiente,email:'cuenta@example.invalid',password,repetir:password};

    assert.equal((await visita('/registro',{...datos,_csrf:''})).status,403);
    assert.equal((await visita('/registro',{...datos,repetir:'distinta'})).status,400);
    const alta=await visita('/registro',datos);
    assert.equal(alta.location,'/login?registro=solicitado');
    assert.equal((await crear('duplicada','CUENTA@example.invalid')).location,alta.location);
    const {rows:[u]}=await db.query("SELECT * FROM usuarios WHERE usuario=$1",[pendiente]);
    assert.equal(u.rol,'cliente');
    assert.equal(u.cliente_id,null);
    assert.ok(await bcrypt.compare(password,u.password_hash));
    assert.equal((await db.query("SELECT count(*)::int n FROM usuarios WHERE lower(email)='cuenta@example.invalid'")).rows[0].n,1);
    await visita('/login');
    const bloqueada=await visita('/login',{identificador:pendiente,password});
    assert.equal(bloqueada.status,403);
    assert.match(bloqueada.html,/aún necesita/);
    assert.equal((await visita('/cliente')).location,'/login');
    assert.equal((await visita(ruta+'/solicitudes/'+u.id+'/aprobar',{cliente_id:ficha.id,confirmar:'true'})).status,302);
    assert.match(await (await req(ruta)).text(),new RegExp(pendiente));
    assert.equal((await portalAdmin('/solicitudes/'+u.id+'/aprobar',{cliente_id:ficha.id})).status,400);
    assert.equal((await portalAdmin('/solicitudes/'+u.id+'/aprobar',{cliente_id:cliente.id,confirmar:'true'})).status,409);
    assert.equal((await portalAdmin('/solicitudes/'+u.id+'/aprobar',{cliente_id:ficha.id,confirmar:'true'})).status,303);
    assert.equal((await portalAdmin('/solicitudes/'+u.id+'/descartar',{confirmar:'true'})).status,409);
    await visita('/login');
    assert.equal((await visita('/login',{identificador:pendiente,password})).location,'/cliente');
    const panel=await visita('/cliente');
    assert.equal(panel.status,200);
    assert.doesNotMatch(panel.html,/Cliente ficticio|FICTICIO-00/);
    assert.equal((await visita('/admin')).status,403);
    assert.equal((await db.query('SELECT email FROM clientes WHERE id=$1',[ficha.id])).rows[0].email,'contacto@example.invalid');

    assert.equal((await visita('/logout',{})).location,'/login');
    await visita('/registro');
    assert.equal((await crear('registro_nuevo','nuevo_registro@example.invalid')).location,alta.location);
    const {rows:[nueva]}=await db.query("SELECT id FROM usuarios WHERE usuario='registro_nuevo'");
    assert.equal((await portalAdmin('/solicitudes/'+nueva.id+'/aprobar',{cliente_id:'nuevo',confirmar:'true'})).status,303);
    assert.equal((await db.query('SELECT c.nombre FROM usuarios u JOIN clientes c ON c.id=u.cliente_id WHERE u.id=$1',[nueva.id])).rows[0].nombre,'Titular de prueba');
    console.log('OK: registro público, aprobación, acceso del cliente y separación de fichas');
};
