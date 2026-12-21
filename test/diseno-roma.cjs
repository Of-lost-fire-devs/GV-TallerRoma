const assert = require('node:assert/strict');
const {mkdirSync} = require('node:fs');
const {join} = require('node:path');
const {entrar,sinDesborde} = require('./navegador.cjs');

module.exports = async ({origin,db,orden}) => {
    const {chromium} = require(process.env.ROMA_PLAYWRIGHT_MODULE || 'playwright');
    const capturas = process.env.ROMA_TEST_CAPTURAS;
    if (capturas) mkdirSync(capturas,{recursive:true});
    const browser = await chromium.launch({
        ...(process.env.ROMA_BROWSER_EXECUTABLE ? {executablePath:process.env.ROMA_BROWSER_EXECUTABLE} : {}),
        headless:true
    });
    const publico = ['/', '/catalogo','/servicios','/contacto','/presupuesto','/login','/registro','/recuperar-clave'];
    const admin = ['','/clientes','/vehiculos','/ordenes','/productos','/productos/vidriera','/presupuestos',
        '/presupuestos/nuevo','/portal-clientes','/pagos','/movimientos','/planes','/suscripciones','/asistencias',
        '/configuracion','/notificaciones'].map(p=>'/admin'+p).concat('/mi-cuenta');
    const {rows:[presupuesto]} = await db.query(`SELECT p.id FROM presupuestos p JOIN usuarios u ON p.cliente_id=u.cliente_id
        WHERE u.usuario='cliente_demo' ORDER BY p.id DESC LIMIT 1`);
    await db.query("UPDATE usuarios SET activo=true WHERE usuario='tech_demo'");
    try {
        for (const width of [390,1280]) {
            const errores = [], externas = [];
            const crear = async () => {
                const c = await browser.newContext({baseURL:origin,viewport:{width,height:900},
                    extraHTTPHeaders:{'X-Forwarded-Proto':'https'},reducedMotion:'reduce'});
                const p = await c.newPage();
                p.on('pageerror',e=>errores.push(e.message));
                p.on('request',r=>{ if(!r.url().startsWith(origin+'/')) externas.push(r.url()); });
                return {c,p};
            };
            const ver = async (p,ruta,nombre,status=200) => {
                const r = await p.goto(ruta);
                assert.equal(r.status(),status,ruta);
                await p.locator('main').waitFor();
                assert.equal(new URL(p.url()).pathname,ruta);
                assert.equal(await p.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--roma-amarillo').trim()),'#ffcd39',ruta);
                assert.equal(await p.locator('img.roma-logo').first().evaluate(img=>img.complete && img.naturalWidth>0),true,ruta);
                assert.deepEqual(await p.locator('a:visible').evaluateAll(enlaces=>enlaces
                    .filter(a=>getComputedStyle(a).textDecorationLine.includes('underline')).map(a=>a.textContent.trim())),[],ruta);
                await sinDesborde(p);
                if(capturas && nombre) await p.screenshot({path:join(capturas,`${nombre}-${width}.png`)});
            };
            const visitante = await crear();
            for (const ruta of publico) await ver(visitante.p,ruta,ruta==='/'?'portada':ruta==='/login'?'acceso':null);
            const fondo = locator => locator.evaluate(e=>getComputedStyle(e).backgroundColor);
            await ver(visitante.p,'/contacto','contacto');
            const ingreso = visitante.p.getByRole('link',{name:'Ver opciones de presupuesto',exact:true});
            const alta = visitante.p.getByRole('link',{name:'Crear cuenta',exact:true});
            assert.equal(await ingreso.evaluate(e=>getComputedStyle(e).borderTopStyle),'solid');
            assert.equal(await fondo(ingreso),'rgb(255, 205, 57)');
            assert.equal(await fondo(alta),'rgb(24, 53, 38)');
            assert.ok((await alta.boundingBox()).height >= 44);
            await alta.click();
            await visitante.p.getByRole('heading',{name:'Crear cuenta de cliente'}).waitFor();
            await ver(visitante.p,'/pantalla-que-no-existe',null,404);
            await visitante.c.close();
            const staff = await crear();
            await entrar(staff.p,'demo_admin','ficticio-no-usar-2026','/admin');
            await ver(staff.p,'/');
            const cuenta = staff.p.getByRole('link',{name:'Mi cuenta: demo_admin'});
            assert.equal(await cuenta.getAttribute('href'),'/mi-cuenta');
            await cuenta.getByText('Administrador').waitFor();
            await ver(staff.p,'/contacto');
            assert.equal(await staff.p.getByRole('link',{name:'Abrir WhatsApp'}).getAttribute('href'), 'https://wa.me/5491100000000');
            assert.equal(await staff.p.getByRole('link',{name:'Iniciar sesión',exact:true}).count(),0);
            for (const ruta of admin) await ver(staff.p,ruta,ruta==='/admin'?'panel':ruta==='/admin/pagos'?'caja':null);
            await ver(staff.p,'/admin/productos','productos');
            assert.equal(await fondo(staff.p.locator('#nuevoProducto')),'rgb(24, 53, 38)');
            await staff.p.locator('.gestionar-stock').first().click();
            await staff.p.locator('#guardarStock.roma-sumar').waitFor();
            await staff.p.waitForFunction(()=>getComputedStyle(document.querySelector('#guardarStock')).backgroundColor==='rgb(24, 53, 38)');
            await staff.p.locator('#stockTipo').selectOption('salida');
            await staff.p.waitForFunction(()=>getComputedStyle(document.querySelector('#guardarStock')).backgroundColor==='rgb(255, 205, 57)');
            await staff.p.locator('#cancelarStock').click();
            await staff.c.close();
            const cliente = await crear();
            await entrar(cliente.p,'cliente_demo','clave-final-navegador-portal-2026','/cliente');
            await ver(cliente.p,'/cliente','portal');
            await cliente.p.getByRole('link',{name:'Volver al inicio',exact:true}).click();
            await cliente.p.getByRole('link',{name:'Mi cuenta: cliente_demo'}).waitFor();
            assert.equal(new URL(cliente.p.url()).pathname,'/');
            await ver(cliente.p,'/cliente/ordenes/'+orden.id);
            await ver(cliente.p,'/cliente/presupuestos/nuevo');
            await ver(cliente.p,'/cliente/presupuestos/'+presupuesto.id);
            await ver(cliente.p,'/cliente/ordenes/2147483640',null,404);
            await cliente.c.close();
            const tecnico = await crear();
            await entrar(tecnico.p,'tech_demo','clave-ficticia-tec-2026','/tecnico');
            for(const ruta of ['/tecnico','/tecnico/pagos','/tecnico/presupuestos']) await ver(tecnico.p,ruta,ruta==='/tecnico'?'tecnico':null);
            await tecnico.c.close();
            assert.deepEqual(errores,[]);
            assert.deepEqual(externas,[]);
        }
        console.log('OK: identidad gráfica, recursos locales y ancho sin desborde en vistas públicas, autenticación, admin, técnico y cliente (390/1280 px)');
    } finally {
        await browser.close();
        await db.query("UPDATE usuarios SET activo=false WHERE usuario='tech_demo'");
    }
};
