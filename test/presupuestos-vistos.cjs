const assert = require('node:assert/strict');
const fs = require('node:fs');

async function migrar(db) {
    const sql = fs.readFileSync('database/migrations/005_presupuestos_vistos.sql','utf8');
    await db.query(`ALTER TABLE presupuestos DROP COLUMN visto_en, DROP COLUMN visto_por;
        ALTER TABLE respuestas DROP COLUMN decision;`);
    await db.query(sql);
    await db.query(sql);
}

async function probar({db, req, csrf, asignada, cliente, tecnico}) {
    const {rows:[e]} = await db.query("SELECT id FROM estados_presupuesto WHERE codigo='pendiente'");
    async function solicitud(orden) {
        return (await db.query('INSERT INTO presupuestos(cliente_id,orden_id,estado_id) VALUES($1,$2,$3) RETURNING id',
            [cliente.id,orden,e.id])).rows[0].id;
    }
    const [propio,ajeno] = await Promise.all([solicitud(asignada.id),solicitud(null)]);
    const ruta = '/tecnico/presupuestos/api/'+propio;
    const pedir = async (url, metodo, datos, codigo=200) => {
        const r = await req(url,{method:metodo,...(datos && {headers:{'Content-Type':'application/json'},
            body:JSON.stringify({_csrf:csrf,...datos})})});
        const j=await r.json();
        assert.equal(r.status,codigo,JSON.stringify(j));
        return j.datos;
    };
    assert.equal((await req('/tecnico/presupuestos')).status,200);
    assert.equal((await pedir(ruta, 'GET')).presupuesto.visto_en,null);
    await pedir('/tecnico/presupuestos/api/'+ajeno,'GET',null,404);
    await pedir('/tecnico/presupuestos/api/'+ajeno+'/visto','PATCH',{},404);
    await pedir('/tecnico/presupuestos/api/'+ajeno+'/respuesta','POST',{decision:'rechazado',mensaje:'No autorizado'},404);
    assert.equal(await pedir(ruta+'/visto','PATCH',{}),true);
    const visto = (await pedir(ruta,'GET')).presupuesto;
    assert.equal(visto.estado_codigo,'pendiente');
    assert.equal(visto.visto_por,tecnico);
    assert.ok(visto.visto_en);
    assert.equal(await pedir(ruta+'/visto','PATCH',{}),false);
    assert.equal((await pedir(ruta,'GET')).presupuesto.visto_en,visto.visto_en);
    await pedir(ruta+'/respuesta','POST',{decision:'aceptado',mensaje:'No preparado'},409);
    const respuesta = await pedir(ruta+'/respuesta','POST',{decision:'rechazado',mensaje:'No podemos tomar la solicitud.'},201);
    assert.equal(respuesta.respuesta.decision,'rechazado');
    assert.equal(respuesta.respuesta.visible_cliente,false);
    assert.equal((await pedir(ruta,'GET')).presupuesto.estado_codigo,'respondido');
    assert.equal((await pedir('/tecnico/presupuestos/api','GET')).presupuestos.some(p=>p.id === ajeno),false);
    console.log('OK: visita auditada una vez, rechazo privado y alcance acotado para técnico');
}

module.exports = {migrar,probar};
