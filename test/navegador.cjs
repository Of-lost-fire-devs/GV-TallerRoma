const assert = require('node:assert/strict');

async function ruta(page, path) {
    const respuesta = await page.goto(path);
    assert.equal(respuesta.status(), 200, path);
    return respuesta;
}

async function entrar(page, usuario, clave, destino) {
    const login = await ruta(page, '/login');
    assert.equal(login.headers()['cache-control'], 'no-store');
    await page.locator('#identificador').fill(usuario);
    await page.locator('#password').fill(clave);
    await Promise.all([
        page.waitForURL(destino),
        page.locator('form button[type="submit"]').click()
    ]);
}

async function sinDesborde(page) {
    const visible = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    assert.ok(visible, 'La página se desborda horizontalmente: ' + page.url());
}

async function presupuestoCliente({ page, admin, orden, producto, width }) {
    await entrar(page, 'cliente_demo', 'clave-final-navegador-portal-2026', '/cliente');
    await sinDesborde(page);
    await page.locator(`a[href="/cliente/ordenes/${orden.id}"]`).click();
    await page.getByText('Avance informado: 35%').waitFor();
    await page.getByRole('link', { name: 'Pedir presupuesto para este equipo' }).click();
    await sinDesborde(page);
    assert.equal(await page.locator('select[name=orden_id]').inputValue(), String(orden.id));
    await page.locator('input[name=codigo]').first().fill(producto.codigo);
    await page.locator('input[name=cantidad]').first().fill('5');
    await Promise.all([
        page.waitForURL(/\/cliente\/presupuestos\/\d+\?guardado=1$/),
        page.getByRole('button', { name:'Enviar solicitud' }).click()
    ]);
    const cotizacion = new URL(page.url()).pathname;
    await page.getByText('Todavía no hay una respuesta publicada.').waitFor();

    const id = cotizacion.split('/').at(-1);
    await ruta(admin, '/admin/presupuestos?solicitud=' + id);
    await admin.locator('#presupuestoModal[open] #detalleEstado').getByText('Revisado', {exact:true}).waitFor();
    const respuesta = 'Respuesta visible para cliente ' + width;
    if (width === 390) {
        await admin.getByRole('button', { name:'Responder presupuesto' }).click();
        await admin.locator('#respuestaDecision').selectOption('aceptado');
        await admin.locator('#respuestaTexto').fill(respuesta);
        await admin.locator('#respuestaPublicar').check();
        assert.ok(await admin.locator('#guardarRespuesta').isDisabled());
        await admin.locator('#respuestaRevisar').click();
    } else await admin.getByRole('button', { name:'Confirmar cantidades y precios' }).click();

    const cantidad = admin.getByLabel('Cantidad confirmada',{exact:true});
    const sumar = admin.getByRole('button',{name:'Sumar una unidad'});
    const quitar = admin.getByRole('button',{name:'Quitar una unidad'});
    assert.equal(await cantidad.inputValue(),'5');
    assert.ok(await sumar.isDisabled());
    await quitar.click();
    assert.equal(await cantidad.inputValue(),'4');
    await sumar.click();
    assert.equal(await cantidad.inputValue(),'5');
    await cantidad.fill('6');
    assert.ok(await admin.locator('#guardarRevision').isDisabled());
    await cantidad.fill('0');
    assert.ok(await quitar.isDisabled());
    await cantidad.fill('5');
    assert.equal(await admin.locator('#revisionCantidad').textContent(),'5');
    await sinDesborde(admin);
    await admin.getByRole('button', { name:'Guardar revisión', exact:true }).click();
    if (width === 390) {
        await admin.locator('#respuestaContenido').waitFor();
        assert.equal(await admin.locator('#respuestaTexto').inputValue(),respuesta);
        assert.equal(await admin.locator('#respuestaDecision').inputValue(),'aceptado');
        assert.equal(await admin.locator('#respuestaCantidad').textContent(),'5');
    } else {
        await admin.getByText('Revisión guardada correctamente.', { exact:true }).waitFor();
        await admin.getByRole('button', { name:'Responder presupuesto', exact:true }).click();
        await admin.locator('#respuestaTexto').fill(respuesta);
    }
    const control = admin.getByRole('checkbox', { name:/Mostrar la respuesta/ });
    assert.equal(await control.isChecked(), width === 390);
    await admin.getByRole('button', { name:'Registrar respuesta', exact:true }).click();
    await admin.getByText('Respuesta registrada correctamente.', { exact:true }).waitFor();
    if (width !== 390) {
        await ruta(page,cotizacion);
        await page.getByText('Todavía no hay una respuesta publicada.').waitFor();
        const publicar = admin.locator('#respuestaPublicarForm');
        assert.equal(await publicar.locator('input[type=checkbox]').isChecked(), false);
        await publicar.locator('input[type=checkbox]').check();
        const [r] = await Promise.all([
            admin.waitForResponse(re => re.url().endsWith('/publicar') && re.request().method() === 'POST'),
            publicar.getByRole('button').click()
        ]);
        assert.equal(r.status(),303);
    }
    await ruta(page,cotizacion);
    await page.getByText(respuesta, { exact:true }).waitFor();
    await page.getByText('Total confirmado por el taller:').waitFor();
    await sinDesborde(page);
}

module.exports = async ({ origin, cliente, orden, ordenCancelada, repuestoCancelado, producto, productoPresupuesto, db }) => {
    const { chromium } = require(process.env.ROMA_PLAYWRIGHT_MODULE || 'playwright');
    const browser = await chromium.launch({
        ...(process.env.ROMA_BROWSER_EXECUTABLE ? { executablePath: process.env.ROMA_BROWSER_EXECUTABLE } : {}),
        headless: true
    });
    try {
        for (const width of [390, 1280]) {
            const externas = [], errores = [];
            async function nuevoContexto() {
                const context = await browser.newContext({
                    baseURL:origin,viewport:{width,height:820},serviceWorkers:'block',
                    extraHTTPHeaders:{'X-Forwarded-Proto':'https'}
                });
                // Simula no tener Internet manteniendo disponible la red local.
                await context.route('**/*', route => {
                    const url = route.request().url();
                    if (url.startsWith(origin+'/')) return route.continue();
                    externas.push(url);
                    return route.abort();
                });
                const page = await context.newPage();
                page.on('pageerror',error=>errores.push(error.message));
                page.on('dialog',dialog=>dialog.accept());
                return {context,page};
            }
            const {context,page}=await nuevoContexto();
            await ruta(page,'/login');
            assert.equal(await page.getByRole('link',{name:/contactar al taller por whatsapp/i}).getAttribute('href'),'https://wa.me/5491100000000');
            await entrar(page, 'demo_admin', 'ficticio-no-usar-2026', '/admin');
            await sinDesborde(page);
            assert.equal(await page.getByText('Trabajos pendientes',{exact:true}).count(),1);
            assert.equal(await page.getByText(/Facturación del día/).count(),1);
            assert.equal(await page.getByText(/2026 Taller Roma/).count(),1);
            const atajo=page.locator('#caja a.resumen-atajo');
            assert.equal(await atajo.evaluate(e=>getComputedStyle(e).textDecorationLine),'none');
            await page.getByText('Registrar retiro',{exact:true}).click();
            await page.getByLabel('Concepto',{exact:true}).fill('Gasto navegador '+width);
            await page.getByLabel('Monto ($)',{exact:true}).fill('15.000,00');
            await Promise.all([page.waitForURL('/admin?retiro=1#caja'),page.getByRole('button',{name:'Guardar retiro'}).click()]);
            await page.getByText('Retiro registrado.',{exact:true}).waitFor();
            await page.getByRole('link',{name:/Ver facturación/}).click();
            const gasto=page.locator('#gastos li').filter({hasText:'Gasto navegador '+width});
            await gasto.getByText('Anular gasto',{exact:true}).click();
            await gasto.getByLabel('Motivo',{exact:true}).fill('Corrección navegador');
            await gasto.getByRole('button',{name:'Confirmar anulación'}).click();
            await gasto.getByText(/Corrección navegador/).waitFor();
            await sinDesborde(page);
            await ruta(page, '/admin/presupuestos/nuevo');
            await sinDesborde(page);
            await page.selectOption('#clientePresupuesto', String(cliente.id));
            await page.selectOption('#ordenPresupuesto', String(orden.id));
            await page.locator('select[name=codigo]').first().selectOption(producto.codigo);
            await page.getByRole('button',{name:'Agregar otro repuesto'}).click();
            await page.locator('select[name=codigo]').last().selectOption(producto.codigo);
            assert.match(await page.locator('select[name=codigo]').last().evaluate(e=>e.validationMessage),/ya está en otra línea/);
            await page.getByRole('button',{name:'Quitar',exact:true}).click();
            const observacion = 'Sin salida externa ' + width;
            await page.locator('textarea[name=mensaje]').fill(observacion);
            await Promise.all([
                page.waitForURL('/admin/presupuestos?guardado=1'),
                page.getByRole('button', { name: 'Registrar presupuesto' }).click()
            ]);
            await sinDesborde(page);
            assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM presupuestos WHERE observaciones=$1', [observacion])).rows[0].n, 1);
            if (width === 390) {
                await ruta(page, '/admin/ordenes');
                await page.locator(`[data-orden="${ordenCancelada.id}"]`).click();
                const devolver = page.locator(`[data-devolver-repuesto="${repuestoCancelado.id}"]`);
                await devolver.click();
                await page.locator('#ordenDevolucionForm textarea[name=motivo]').fill('Repuesto no utilizado en verificación local.');
                const [r] = await Promise.all([
                    page.waitForResponse(re => re.url().endsWith('/devolver') && re.request().method() === 'POST'),
                    page.locator('#ordenDevolucionForm button[type=submit]').click()
                ]);
                assert.equal(r.status(), 200);
            }
            const clienteUI = await nuevoContexto();
            await presupuestoCliente({page:clienteUI.page, admin:page, orden, producto:productoPresupuesto, width});
            await clienteUI.context.close();
            assert.deepEqual(externas, [], 'La app depende de recursos de Internet');
            assert.deepEqual(errores, []);
            await context.close();
        }
        console.log('OK: Chromium 390/1280 px sin recursos externos; login, solicitudes/respuestas de cliente y devolución de repuesto desde el taller');
    } finally {
        await browser.close();
    }
};

module.exports.entrar = entrar;
module.exports.ruta = ruta;
module.exports.sinDesborde = sinDesborde;
