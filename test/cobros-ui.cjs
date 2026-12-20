const assert=require('node:assert/strict');
const {entrar,ruta,sinDesborde}=require('./navegador.cjs');

module.exports=async ({origin,producto,db})=>{
    const {chromium}=require(process.env.ROMA_PLAYWRIGHT_MODULE || 'playwright');
    const browser=await chromium.launch({
        ...(process.env.ROMA_BROWSER_EXECUTABLE ? {executablePath:process.env.ROMA_BROWSER_EXECUTABLE} : {}),
        headless:true
    });
    try {
        for (const width of [390,1280]) {
            const contexto=await browser.newContext({baseURL:origin,viewport:{width,height:820},
                extraHTTPHeaders:{'X-Forwarded-Proto':'https'}});
            const page=await contexto.newPage(), errores=[];
            page.on('pageerror',e=>errores.push(e.message));
            await entrar(page,'demo_admin','ficticio-no-usar-2026','/admin');
            await ruta(page,'/admin/pagos');
            await sinDesborde(page);
            assert.equal(await page.locator('#cobro-orden').inputValue(),'');
            await page.locator('#cobro-buscar').fill(producto.codigo);
            await page.getByRole('button',{name:/Agregar Repuesto/}).click();
            assert.match(await page.locator('#cobro-total').textContent(),/12,00/);
            const importe=page.getByLabel('Monto recibido');
            await importe.fill('20000');
            await importe.blur();
            assert.match(await importe.inputValue(),/20\.000,00/);
            assert.match(await page.locator('#cobro-diferencia').textContent(),/19\.988,00/);
            const metodo=page.getByLabel('Método de pago');
            const tipo=page.getByLabel('Tipo de tarjeta');
            await metodo.selectOption('tarjeta');
            assert.equal(await tipo.isVisible(),true);
            await tipo.selectOption('credito');
            await metodo.selectOption('efectivo');
            assert.equal(await tipo.isVisible(),false);
            await importe.fill('20');
            const [respuesta]=await Promise.all([
                page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/admin/pagos')),
                page.getByRole('button',{name:'Registrar cobro',exact:true}).click()
            ]);
            assert.equal(respuesta.status(),303);
            await page.getByText('Cambios guardados.',{exact:true}).waitFor();
            await sinDesborde(page);
            assert.equal((await db.query(`SELECT COUNT(*)::int AS n FROM pagos
                WHERE orden_id IS NULL AND anulado_en IS NULL AND monto=12 AND monto_entregado=20`)).rows[0].n,width===390?1:2);
            assert.deepEqual(errores,[]);
            await contexto.close();
        }
        console.log('OK: Chromium 390/1280 px, buscador, importe argentino, crédito/débito y venta con vuelto');
    } finally { await browser.close(); }
};
