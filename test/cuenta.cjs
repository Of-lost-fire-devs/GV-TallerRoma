'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { setTimeout: esperar } = require('node:timers/promises');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { SMTPServer } = require('smtp-server');

const port = Number(process.env.ROMA_TEST_DB_PORT), password = process.env.ROMA_TEST_DB_PASSWORD;
if (!port || !password) throw new Error('Usá una base local vacía y descartable.');
const host='127.0.0.1', user='taller_roma_app', database='taller_roma';
const db=new Pool({host,port,password,user,database});
const dir=fs.mkdtempSync(join(tmpdir(),'roma-cuenta-'));
const inbox=[];
let app, smtp, base;
const sql=(text,params)=>db.query(text,params);

async function navegador() {
    let cookie, csrf;
    return async (path,body) => {
        const r=await fetch(base+path,{
            method:body?'POST':'GET',body:body && new URLSearchParams({_csrf:csrf,...body}),
            redirect:'manual',headers:cookie?{Cookie:cookie}:{},signal:AbortSignal.timeout(8000)
        });
        const next=r.headers.get('set-cookie');
        if(next) cookie=next.split(';')[0];
        const html=await r.text();
        csrf=html.match(/name="_csrf" value="([^"]+)"/)?.[1] || csrf;
        return {status:r.status,location:r.headers.get('location'),html};
    };
}
const entrar=async (browser,identificador,password,destino='/admin')=>{
    await browser('/login');
    const r=await browser('/login',{identificador,password});
    assert.equal(r.location,destino);
};
async function codigo(destino,anterior) {
    for(let i=0;i<50;i++){
        const item=inbox.slice(anterior).find(x=>x.to===destino);
        if(item) {
            assert(item.tls,'El código se entregó sin TLS');
            return item.text.match(/es: (\d{6})/)[1];
        }
        await esperar(80);
    }
    assert.fail('El correo no llegó al buzón SMTP local.');
}
async function inicio() {
    const { rows:[dbInfo] }=await sql("SELECT to_regclass('public.usuarios') AS existente");
    assert.equal(dbInfo.existente,null,'Solo base descartable vacía.');
    await sql(fs.readFileSync('database/schema.sql','utf8'));
    await sql(fs.readFileSync('database/seed.sql','utf8'));
    for(const f of fs.readdirSync('database/migrations').filter(f=>f.endsWith('.sql') && !f.startsWith('009_')).sort()){
        const migration=fs.readFileSync('database/migrations/'+f,'utf8');
        await sql(migration); await sql(migration);
    }
    const secret='solo-demo-roma-2026', h=await bcrypt.hash(secret,4);
    await sql(`INSERT INTO usuarios(nombre,usuario,email,password_hash,rol)
        VALUES ('Cuenta Demo','cuenta_demo','original@example.invalid',$1,'admin'),
               ('Técnico Demo','tecnico_demo','ocupado@example.invalid',$1,'tecnico')`,[h]);

    const key=join(dir,'key.pem'), cert=join(dir,'cert.pem');
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost',
        '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
    smtp=new SMTPServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert),
        onAuth(auth,s,cb){ return s.secure && auth.username==='taller' && auth.password===secret
            ? cb(null,{user:'taller'}) : cb(new Error('Credencial SMTP inválida')); },
        onData(stream,s,cb){
            let text='';
            stream.setEncoding('utf8').on('data',x=>text+=x).on('end',()=>{
                inbox.push({text,tls:s.secure,to:s.envelope.rcptTo[0].address});
                cb();
            });
        }});
    await new Promise(resolve=>smtp.listen(0,host,resolve));
    process.env.NODE_EXTRA_CA_CERTS=cert;
    require('node:tls').setDefaultCACertificates([
        ...require('node:tls').getCACertificates('default'), fs.readFileSync(cert,'utf8')
    ]);
    Object.assign(process.env,{NODE_ENV:'development',SESSION_SECRET:randomUUID(),STORAGE_DIR:dir,
        DB_HOST:host,DB_PORT:String(port),DB_NAME:database,DB_USER:user,DB_PASSWORD:password,DB_SSL:'false',
        ROMA_SMTP_HOST:host,ROMA_SMTP_PORT:String(smtp.server.address().port),ROMA_SMTP_FROM:'taller@example.invalid',
        ROMA_SMTP_USER:'taller',ROMA_SMTP_PASS:secret});
    process.env.ROMA_REGISTRO_AUTOMATICO='true';
    await require('../backend/services/registro-correo.service').inicializar();
    app=require('../backend/app').listen(0,host);
    await new Promise(resolve=>app.once('listening',resolve));
    base=`http://${host}:${app.address().port}`;
    return secret;
}
async function main() {
    const original=await inicio(), nueva='cambio-valido-2026', final='recuperada-2026';
    const a=await navegador(), b=await navegador();
    await entrar(a,'cuenta_demo',original); await entrar(b,'cuenta_demo',original);
    assert.match((await a('/admin')).html,/href="\/mi-cuenta"/);
    assert.match((await a('/mi-cuenta')).html,/Sin verificar/);
    assert.equal((await a('/mi-cuenta/clave',{actual:original,nueva,repetir:nueva,_csrf:''})).status,403);
    assert.equal((await a('/mi-cuenta/clave',{actual:'incorrecta',nueva,repetir:nueva})).status,400);
    assert.equal((await a('/mi-cuenta/clave',{actual:original,nueva,repetir:nueva})).location,'/login?clave=actualizada');
    assert.equal((await b('/mi-cuenta')).location,'/login');
    await entrar(a,'cuenta_demo',nueva);
    await a('/mi-cuenta');
    const smtpHost=process.env.ROMA_SMTP_HOST;
    delete process.env.ROMA_SMTP_HOST;
    const offline='sin-smtp@example.invalid';
    assert.match((await a('/mi-cuenta')).html,/Guardar correo/);
    assert.equal((await a('/mi-cuenta/correo',{actual:'incorrecta',email:offline})).status,400);
    assert.equal((await a('/mi-cuenta/correo',{actual:nueva,email:'ocupado@example.invalid'})).status,409);
    assert.equal((await a('/mi-cuenta/correo',{actual:nueva,email:offline})).location,'/login?correo=guardado');
    await entrar(a,offline,nueva);
    assert.match((await a('/mi-cuenta')).html,/sin-smtp@example\.invalid · Sin verificar/);
    assert.equal(inbox.length,0);
    process.env.ROMA_SMTP_HOST=smtpHost;
    const email='nuevo@example.invalid';
    assert.equal((await a('/mi-cuenta/correo',{actual:nueva,email:'ocupado@example.invalid'})).status,409);
    assert.equal((await a('/mi-cuenta/correo',{actual:nueva,email})).status,200);
    const confirmacion=await codigo(email,0);
    assert.equal((await sql("SELECT email FROM usuarios WHERE usuario='cuenta_demo'")).rows[0].email,offline);
    assert.equal((await a('/mi-cuenta/correo/confirmar',{codigo:confirmacion})).location,'/login?correo=actualizado');
    assert.match((await a('/login?correo=actualizado')).html,/Correo verificado/);
    await entrar(a,email,nueva);
    assert.match((await a('/mi-cuenta')).html,/nuevo@example\.invalid · Verificado/);

    const n=await navegador(), r=await navegador();
    await n('/recuperar-clave');
    const inexistente=await n('/recuperar-clave',{identificador:'no_existe'});
    await r('/recuperar-clave');
    const idx=inbox.length;
    const existe=await r('/recuperar-clave',{identificador:email});
    assert.equal(inexistente.status,existe.status);
    const sinCsrf=x=>x.replace(/name="_csrf" value="[^"]+"/g,'');
    assert.equal(sinCsrf(inexistente.html),sinCsrf(existe.html),'La respuesta pública distingue cuentas.');
    const pin=await codigo(email,idx);
    const otro=pin==='000000'?'000001':'000000';
    const reseteo={codigo:pin,nueva:final,repetir:final};
    // El correo solo sirve desde la sesión que lo solicitó.
    assert.equal((await n('/recuperar-clave/confirmar',reseteo)).status,400);
    await r('/recuperar-clave',{identificador:email}); // no invalida el PIN en el intervalo
    for(let i=0;i<5;i++) assert.equal((await r('/recuperar-clave/confirmar',{...reseteo,codigo:otro})).status,400);
    assert.equal((await r('/recuperar-clave/confirmar',reseteo)).status,400);
    await sql("UPDATE codigos_cuenta SET creado_en=NOW()-INTERVAL '61 seconds' WHERE tipo='clave'");
    await r('/recuperar-clave',{identificador:email});
    let valido=await codigo(email,idx+1);
    await sql("UPDATE codigos_cuenta SET vence_en=NOW()-INTERVAL '1 second',creado_en=NOW()-INTERVAL '61 seconds' WHERE tipo='clave'");
    assert.equal((await r('/recuperar-clave/confirmar',{...reseteo,codigo:valido})).status,400);
    await r('/recuperar-clave',{identificador:email});
    valido=await codigo(email,idx+2);
    assert.equal((await r('/recuperar-clave/confirmar',{...reseteo,codigo:valido})).location,'/login?clave=actualizada');
    assert.equal((await a('/mi-cuenta')).location,'/login');
    await r('/recuperar-clave');
    assert.equal((await r('/recuperar-clave/confirmar',{...reseteo,codigo:valido})).status,400);
    assert.equal((await r('/login',{identificador:email,password:nueva})).status,400);
    await entrar(r,email,final);
    assert.equal(inbox.length,4);
    const registro=await navegador(), ajeno=await navegador();
    const registroEmail='registro@example.invalid', usuario='nuevo_cliente';
    await sql('INSERT INTO clientes(nombre,email) VALUES($1,$2)',['Ficha ajena',registroEmail]);
    const signup={nombre:'Cliente nuevo',usuario,email:registroEmail,password:original,repetir:original};
    assert.match((await registro('/registro')).html,/Enviar código/);
    assert.equal((await registro('/registro',signup)).location,'/registro/verificar');
    const alta=await codigo(registroEmail,4);
    assert.equal((await sql('SELECT id FROM usuarios WHERE usuario=$1',[usuario])).rowCount,0);
    await ajeno('/login');
    assert.equal((await ajeno('/registro/verificar',{codigo:alta})).location,'/registro');
    assert.equal((await ajeno('/login',{identificador:usuario,password:original})).status,400);
    assert.match((await registro('/registro/verificar')).html,/Código de seis dígitos/);
    assert.equal((await registro('/registro/verificar',{codigo:alta==='000000'?'000001':'000000'})).status,400);
    assert.match((await registro('/registro/verificar',{codigo:alta})).location,/registro=verificado/);
    assert.equal((await registro('/registro/verificar',{codigo:alta})).location,'/registro');
    await entrar(registro,usuario,original,'/cliente');
    const {rows:[creada]}=await sql(`SELECT u.rol,u.email_verificado_en,c.nombre FROM usuarios u
        JOIN clientes c ON c.id=u.cliente_id WHERE u.usuario=$1`,[usuario]);
    assert.ok(creada.email_verificado_en);
    assert.equal(creada.rol,'cliente');
    assert.equal(creada.nombre,'Cliente nuevo');
    assert.equal((await registro('/admin')).status,403);
    console.log('Registro: alta por correo autenticado, no reutilización y ficha aislada.');

    console.log('Cuenta: cambio de clave y correo, SMTP autenticado con TLS, sesiones, expiración, intentos y reutilización verificados.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
    if(app) await new Promise(resolve=>app.close(resolve));
    if(smtp) await new Promise(resolve=>smtp.close(resolve));
    await require('../backend/config/database').end().catch(()=>{});
    await db.end(); fs.rmSync(dir,{recursive:true,force:true});
});
