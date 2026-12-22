const assert = require('node:assert/strict');
const {ruta,sinDesborde,entrar} = require('./navegador.cjs');

async function revisarEncabezadoYPie(page, cuenta) {
    const marca = page.locator('header .barra > .marca');
    const acceso = page.locator('header .barra > .acceso');
    if (cuenta) assert.equal(await acceso.locator('strong').textContent(),cuenta);
    const [logo,usuario] = await Promise.all([marca.boundingBox(),acceso.boundingBox()]);
    assert.ok(Math.abs((logo.y+logo.height/2)-(usuario.y+usuario.height/2)) < 1,
        'Logo y cuenta comparten el mismo eje vertical');
    assert.ok(logo.x+logo.width <= usuario.x,'Logo y cuenta no se superponen');
    assert.equal(await page.locator('footer :is(a,img,svg)').count(),0);
    assert.equal((await page.locator('footer').textContent()).trim(),'© Taller Roma 2026');
    await sinDesborde(page);
}

module.exports = async ({origin,db}) => {
    const {chromium} = require(process.env.ROMA_PLAYWRIGHT_MODULE || 'playwright');
    const browser = await chromium.launch({
        ...(process.env.ROMA_BROWSER_EXECUTABLE ? {executablePath:process.env.ROMA_BROWSER_EXECUTABLE} : {}),
        headless:true
    });
    try {
        await db.query(`INSERT INTO productos(codigo,nombre,categoria_id,marca_id,precio,visibilidad)
            SELECT 'CAT-PRUEBA-'||i, 'Prueba de catálogo '||lpad(i::text,2,'0'), p.categoria_id,p.marca_id,1,'catalogo'
            FROM productos p CROSS JOIN generate_series(1,32) AS i WHERE p.codigo='VID-1'`);
        for (const width of [390,1280]) {
            const context = await browser.newContext({baseURL:origin,viewport:{width,height:820},reducedMotion:'reduce',
                extraHTTPHeaders:{'X-Forwarded-Proto':'https'}});
            const page = await context.newPage(), errores = [], externas = [];
            page.on('pageerror',error=>errores.push(error.message));
            page.on('request',r=>{ if (!r.url().startsWith(origin+'/')) externas.push(r.url()); });
            await ruta(page,'/');
            await revisarEncabezadoYPie(page);
            if (width === 390) {
                await page.setViewportSize({width:320,height:820});
                await revisarEncabezadoYPie(page);
                await page.setViewportSize({width,height:820});
            }
            for (const nombre of ['Repuesto anterior','Repuesto siguiente']) {
                const flecha = page.getByRole('button',{name:nombre});
                assert.equal(await flecha.locator('svg[aria-hidden=true]').count(),1);
                const estilo = await flecha.evaluate(el=>{
                    const s = getComputedStyle(el);
                    return [s.backgroundColor,s.borderRadius,el.getBoundingClientRect().width];
                });
                assert.deepEqual(estilo,['rgb(41, 68, 90)','50%',44]);
            }
            await page.getByRole('button',{name:'Repuesto siguiente'}).click();
            await page.waitForFunction(()=>document.querySelector('.renglon').scrollLeft>0);
            await page.getByRole('button',{name:'Repuesto anterior'}).click();
            await page.waitForFunction(()=>document.querySelector('.renglon').scrollLeft<=2);
            assert.equal(await page.locator('.pausa-carrusel').isVisible(),false);
            const auto = await browser.newContext({baseURL:origin,viewport:{width,height:820},hasTouch:width===390});
            const portada = await auto.newPage();
            await ruta(portada,'/');
            const lista = portada.locator('.renglon');
            const posicion = () => lista.evaluate(el => el.scrollLeft);
            await lista.scrollIntoViewIfNeeded();
            await portada.waitForFunction(() => document.querySelector('.renglon').scrollLeft >= 18);
            const caja = await lista.boundingBox();
            const x = Math.floor(caja.x + 25);
            const y = Math.floor(Math.max(0,caja.y) + 30);
            if (width === 390) {
                const touch = await auto.newCDPSession(portada);
                await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
                const fija = await posicion();
                await portada.waitForTimeout(400);
                assert.equal(await posicion(),fija,'El carrusel se detiene con el dedo apoyado');
                await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
                await portada.waitForFunction(fija=>document.querySelector('.renglon').scrollLeft>=fija+10,fija);
            } else {
                await portada.mouse.move(x,y);
                await portada.mouse.down();
                const fija = await posicion();
                await portada.waitForTimeout(400);
                assert.equal(await posicion(),fija,'El carrusel se detiene al mantener el clic');
                await portada.mouse.move(0,0);
                await portada.mouse.up();
                await portada.waitForFunction(fija=>document.querySelector('.renglon').scrollLeft>=fija+10,fija);
            }
            await portada.getByRole('button',{name:'Pausar',exact:true}).click();
            const fija = await posicion();
            await portada.waitForTimeout(250);
            assert.equal(await posicion(),fija);
            await portada.getByRole('button',{name:'Reanudar',exact:true}).click();
            await portada.waitForFunction(fija=>document.querySelector('.renglon').scrollLeft>=fija+6,fija);
            await lista.evaluate(el=>{el.scrollLeft=el.scrollWidth-el.clientWidth-3;});
            await portada.waitForFunction(()=>document.querySelector('.renglon').scrollLeft<25);
            await auto.close();
            await page.getByRole('link',{name:'Ver catálogo completo'}).click();
            await sinDesborde(page);
            await page.getByRole('textbox',{name:'Vehículo'}).fill('modelo uno');
            await page.getByRole('textbox',{name:'Año'}).fill('2015');
            await page.getByRole('button',{name:'Buscar',exact:true}).click();
            await page.getByText('1 repuesto encontrado').waitFor();
            await page.getByRole('link',{name:'Limpiar'}).click();
            const resultados = page.locator('[data-resultados-lista]');
            const tarjeta = (lista,nombre) => lista.locator('[data-repuesto]').filter({has:page.getByRole('heading',{name:nombre,exact:true})});
            const cambiar = (lista,nombre) => tarjeta(lista,nombre).locator('.catalogo-elegir').click();
            const bujia = tarjeta(resultados,'Bujía de prueba');
            await bujia.getByText('Ver producto',{exact:true}).click();
            const detalle = page.getByRole('dialog',{name:'Bujía de prueba'});
            await detalle.getByText('Vehículos de referencia',{exact:true}).waitFor();
            await detalle.getByRole('button',{name:'Cerrar'}).click();
            assert.equal(await bujia.getByRole('button',{name:'Reducir cantidad'}).isDisabled(),true);
            await bujia.getByRole('button',{name:'Aumentar cantidad'}).click();
            await cambiar(resultados,'Bujía de prueba');
            assert.equal(await resultados.locator('[data-repuesto]:visible').first().locator('h3').textContent(),'Bujía de prueba');
            assert.equal(await resultados.locator('.ficha-elegida').count(),1);
            assert.equal(await page.getByRole('heading',{name:'Mi selección',exact:true}).count(),0);
            await cambiar(resultados,'Bujía de prueba');
            assert.equal(await resultados.locator('.ficha-elegida').count(),0);
            await cambiar(resultados,'Bujía de prueba');
            await bujia.getByRole('button',{name:'Aumentar cantidad'}).click();
            await bujia.getByRole('button',{name:'Reducir cantidad'}).click();
            await page.getByRole('textbox',{name:'Repuesto'}).fill('filtro de prueba');
            await page.getByRole('button',{name:'Buscar',exact:true}).click();
            await resultados.locator('.ficha-elegida').first().waitFor({state:'hidden'});
            assert.equal(await tarjeta(resultados,'Correa de prueba').count(),0);
            await cambiar(resultados,'Filtro de prueba');
            await page.getByRole('link',{name:'Limpiar'}).click();
            await tarjeta(resultados,'Filtro de prueba').waitFor();
            assert.deepEqual(await resultados.locator('.ficha-elegida:visible h3').allTextContents(),['Filtro de prueba','Bujía de prueba']);
            await sinDesborde(page);
            assert.deepEqual(await page.locator('form[data-seleccion]').evaluate(form=>[...new FormData(form)]),[
                ['repuesto','VID-1'],['cantidad_VID-1','2'],['repuesto','VID-2']
            ]);
            await page.getByRole('button',{name:'Solicitar presupuesto'}).click();
            await page.waitForURL(url=>url.pathname==='/presupuesto' && url.searchParams.has('repuesto'));
            await page.getByRole('heading',{name:'Mi selección'}).waitFor();
            assert.match(await page.locator('.seleccion-lista').textContent(),/VID-1 · Cantidad: 2/);
            await sinDesborde(page);
            await page.getByRole('link',{name:'Volver al catálogo'}).click();
            await tarjeta(resultados,'Bujía de prueba').waitFor();
            assert.deepEqual(await resultados.locator('.ficha-elegida:visible h3').allTextContents(),['Filtro de prueba','Bujía de prueba']);
            await page.getByRole('link',{name:'Presupuesto',exact:true}).click();
            await page.getByRole('link',{name:'Continuar en mi cuenta'}).click();
            await page.locator('#identificador').fill('cliente_demo');
            await page.locator('#password').fill('clave-final-navegador-portal-2026');
            await page.getByRole('button',{name:'Iniciar sesión'}).click();
            await page.waitForURL(url=>url.pathname==='/cliente/presupuestos/nuevo');
            assert.deepEqual(await page.locator('input[name=codigo]').evaluateAll(campos=>campos.map(c=>c.value).slice(0,2)),
                ['VID-1','VID-2']);
            assert.deepEqual(await page.locator('input[name=cantidad]').evaluateAll(campos=>campos.map(c=>c.value).slice(0,2)),['2','1']);
            await sinDesborde(page);
            await ruta(page,'/');
            await revisarEncabezadoYPie(page,'cliente_demo');
            if (width === 390) {
                for (const compacto of [320,768]) {
                    await page.setViewportSize({width:compacto,height:820});
                    await revisarEncabezadoYPie(page,'cliente_demo');
                }
                await page.setViewportSize({width,height:820});
            }
            // Crea una sesión de administrador separada del cliente.
            const pruebaCupo = await browser.newContext({baseURL:origin,viewport:{width,height:820},reducedMotion:'reduce'});
            const listaCupo = await pruebaCupo.newPage();
            await ruta(listaCupo,'/catalogo?q=CAT-PRUEBA');
            const grilla = listaCupo.locator('[data-resultados-lista]');
            const tarjetas = grilla.locator('[data-repuesto]:visible');
            const columnas = () => grilla.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
            assert.equal(await columnas(),width===390 ? 2 : 5);
            assert.equal(await tarjetas.count(),width===390 ? 10 : 30);
            assert.equal(await listaCupo.locator('[data-numeros] button').count(),width===390 ? 4 : 2);
            await listaCupo.getByRole('button',{name:'Página 2',exact:true}).click();
            assert.match(await tarjetas.first().textContent(),width===390 ? /catálogo 11/ : /catálogo 31/);
            const original = await tarjetas.first().locator('h3').textContent();
            await tarjetas.first().locator('.catalogo-elegir').click();
            assert.equal(await tarjetas.first().locator('h3').textContent(),original);
            assert.equal(await listaCupo.locator('[aria-current=page][aria-label="Página 1"]').count(),1);
            assert.equal(await tarjetas.count(),width===390 ? 10 : 30);
            await listaCupo.reload();
            assert.equal(await tarjetas.first().locator('h3').textContent(),original);
            await tarjetas.first().locator('.catalogo-elegir').click();
            assert.equal(await tarjetas.first().locator('h3').textContent(),original);
            assert.equal(await listaCupo.locator('[aria-current=page][aria-label="Página 2"]').count(),1);
            if (width===390) {
                await listaCupo.getByRole('button',{name:'Página 4',exact:true}).click();
                assert.equal(await tarjetas.count(),2);
                await listaCupo.setViewportSize({width:320,height:820});
                assert.equal(await columnas(),2);
                await sinDesborde(listaCupo);
            }
            await listaCupo.getByRole('button',{name:'Página 1',exact:true}).click();
            const tachos = grilla.locator('[data-repuesto]:not(.ficha-elegida):visible .catalogo-elegir');
            for (let i=0;i<10;i++) await tachos.first().click();
            assert.match(await listaCupo.locator('[data-contador]').textContent(),/10 de 10/);
            assert.equal(await listaCupo.locator('[data-resultados-lista] input[type=checkbox]:disabled').count(),22);
            await grilla.locator('.ficha-elegida .catalogo-elegir').first().click();
            assert.equal(await listaCupo.locator('[data-resultados-lista] input[type=checkbox]:disabled').count(),0);
            await sinDesborde(listaCupo);
            await pruebaCupo.close();
            const otro = await browser.newContext({baseURL:origin,viewport:{width,height:820},
                extraHTTPHeaders:{'X-Forwarded-Proto':'https'}});
            const admin = await otro.newPage();
            await entrar(admin,'demo_admin','ficticio-no-usar-2026','/admin');
            await ruta(admin,'/admin/productos');
            await admin.getByRole('link',{name:'Configurar vidriera y carrusel'}).click();
            await sinDesborde(admin);
            await admin.getByRole('searchbox',{name:'Buscar repuesto'}).fill('bujia');
            await admin.getByRole('button',{name:'Buscar',exact:true}).click();
            await admin.locator('select[name=visibilidad]').selectOption('catalogo');
            await admin.getByRole('searchbox',{name:'Buscar repuesto'}).fill('filtro de prueba');
            await admin.getByRole('button',{name:'Buscar',exact:true}).click();
            await admin.locator('select[name=visibilidad]').selectOption('catalogo');
            assert.match(await admin.locator('[data-vidriera-resumen]').textContent(),/2 cambios sin guardar/);
            await ruta(page,'/');
            assert.equal(await page.getByRole('heading',{name:'Bujía de prueba',exact:true}).count(),1);
            await admin.getByRole('button',{name:'Guardar cambios',exact:true}).click();
            await admin.getByRole('status').filter({hasText:'Visibilidad guardada'}).waitFor();
            await ruta(page,'/');
            assert.equal(await page.getByRole('heading',{name:'Filtro de prueba',exact:true}).count(),0);
            await admin.locator('select[name=visibilidad]').selectOption('destacado');
            await admin.getByRole('searchbox',{name:'Buscar repuesto'}).fill('bujia');
            await admin.getByRole('button',{name:'Buscar',exact:true}).click();
            assert.equal(await admin.locator('select[name=visibilidad]').inputValue(),'catalogo');
            await ruta(page,'/');
            assert.equal(await page.getByRole('heading',{name:'Bujía de prueba',exact:true}).count(),0);
            await ruta(page,'/catalogo');
            assert.equal(await page.getByRole('heading',{name:'Bujía de prueba',exact:true}).count(),1);
            await admin.locator('select[name=visibilidad]').selectOption('interna');
            await admin.getByRole('button',{name:'Guardar cambios',exact:true}).click();
            await admin.getByRole('status').filter({hasText:'Visibilidad guardada'}).waitFor();
            await ruta(page,'/catalogo');
            assert.equal(await page.getByRole('heading',{name:'Bujía de prueba',exact:true}).count(),0);
            await admin.locator('select[name=visibilidad]').selectOption('destacado');
            await admin.getByRole('button',{name:'Guardar cambios',exact:true}).click();
            await admin.getByRole('status').filter({hasText:'Visibilidad guardada'}).waitFor();
            await ruta(page,'/');
            assert.equal(await page.getByRole('heading',{name:'Bujía de prueba',exact:true}).count(),1);
            await otro.close();
            assert.deepEqual(errores,[]);
            assert.deepEqual(externas,[]);
            await context.close();
        }
        console.log('OK: selección en la misma grilla, posición original, cantidades y paginación en Chromium 390/1280 px');
    } finally {
        await browser.close();
        await db.query("DELETE FROM productos WHERE codigo LIKE 'CAT-PRUEBA-%'");
    }
};
