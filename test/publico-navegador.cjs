const assert = require('node:assert/strict');
const {ruta,sinDesborde} = require('./navegador.cjs');

module.exports = async ({origin}) => {
    const {chromium} = require(process.env.ROMA_PLAYWRIGHT_MODULE || 'playwright');
    const browser = await chromium.launch({
        ...(process.env.ROMA_BROWSER_EXECUTABLE ? {executablePath:process.env.ROMA_BROWSER_EXECUTABLE} : {}),
        headless:true
    });
    try {
        for (const width of [390,1280]) {
            const context = await browser.newContext({baseURL:origin,viewport:{width,height:820},reducedMotion:'reduce',
                extraHTTPHeaders:{'X-Forwarded-Proto':'https'}});
            const page = await context.newPage(), errores = [], externas = [];
            page.on('pageerror',error=>errores.push(error.message));
            page.on('request',r=>{ if (!r.url().startsWith(origin+'/')) externas.push(r.url()); });
            await ruta(page,'/');
            await sinDesborde(page);
            await page.getByRole('button',{name:'Repuesto siguiente'}).click();
            await page.waitForFunction(()=>document.querySelector('.renglon').scrollLeft>0);
            await page.getByRole('button',{name:'Repuesto anterior'}).click();
            await page.waitForFunction(()=>document.querySelector('.renglon').scrollLeft<=2);
            await page.getByRole('link',{name:'Ver catálogo completo'}).click();
            await sinDesborde(page);
            await page.getByRole('textbox',{name:'Vehículo'}).fill('modelo uno');
            await page.getByRole('textbox',{name:'Año'}).fill('2015');
            await page.getByRole('button',{name:'Buscar',exact:true}).click();
            await page.getByText('1 repuesto encontrado').waitFor();
            await page.getByRole('link',{name:'Limpiar'}).click();
            await page.getByRole('checkbox',{name:'Seleccionar Bujía de prueba'}).check();
            await page.getByRole('checkbox',{name:'Seleccionar Filtro de prueba'}).check();
            await page.getByRole('button',{name:'Revisar selección'}).click();
            await page.getByRole('heading',{name:'Mi selección'}).waitFor();
            await sinDesborde(page);
            await page.getByRole('link',{name:'Continuar en mi cuenta'}).click();
            await page.locator('#identificador').fill('cliente_demo');
            await page.locator('#password').fill('clave-final-navegador-portal-2026');
            await page.getByRole('button',{name:'Iniciar sesión'}).click();
            await page.waitForURL(url=>url.pathname==='/cliente/presupuestos/nuevo');
            assert.deepEqual(await page.locator('input[name=codigo]').evaluateAll(campos=>campos.map(c=>c.value).slice(0,2)),
                ['VID-1','VID-2']);
            await sinDesborde(page);
            assert.deepEqual(errores,[]);
            assert.deepEqual(externas,[]);
            await context.close();
        }
        console.log('OK: portada, carrusel, filtros y selección hasta presupuesto en Chromium 390/1280 px');
    } finally {
        await browser.close();
    }
};
