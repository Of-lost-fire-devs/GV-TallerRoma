const assert = require('node:assert/strict');
const { entrar, sinDesborde } = require('./navegador.cjs');

module.exports = async ({origin,cliente,unidad,sinUnidad}) => {
    const {chromium} = require(process.env.ROMA_PLAYWRIGHT_MODULE || 'playwright');
    const browser = await chromium.launch({headless:true,
        executablePath:process.env.ROMA_BROWSER_EXECUTABLE || undefined});
    try {
        const pagina = await browser.newPage({baseURL:origin,viewport:{width:390,height:900},
            extraHTTPHeaders:{'X-Forwarded-Proto':'https'}});
        await entrar(pagina,'demo_admin','ficticio-no-usar-2026','/admin');
        assert.equal((await pagina.goto('/admin/asistencias')).status(),200);
        await sinDesborde(pagina);
        const form = pagina.locator('[data-alta-asistencia]');
        const buscar = form.locator('[data-buscar-cliente]');
        const personas = form.locator('[name=cliente_id]');
        const vehiculos = form.locator('[name=vehiculo_cliente_id]');
        const enviar = form.getByRole('button',{name:'Registrar asistencia'});
        assert.ok(await vehiculos.isDisabled());
        for (const texto of ['demo_sin_unidad','20123456783','inigo']) {
            await buscar.fill(texto);
            assert.deepEqual(await personas.locator('option').evaluateAll(os=>os.map(o=>o.value)),['',String(sinUnidad)]);
        }
        await personas.selectOption(String(sinUnidad));
        assert.match(await form.getByRole('status').textContent(),/No hay vehículos registrados/);
        assert.ok(await vehiculos.isDisabled() && await enviar.isDisabled());
        await buscar.fill('cliente ficticio');
        await personas.selectOption(String(cliente));
        assert.deepEqual(await vehiculos.locator('option').evaluateAll(os=>os.map(o=>o.value)),['',String(unidad)]);
        await vehiculos.selectOption(String(unidad));
        assert.ok(await enviar.isEnabled());
        await buscar.fill('sin resultados');
        assert.ok(await enviar.isDisabled() && await vehiculos.isDisabled());
    } finally { await browser.close(); }
    console.log('OK: selector vial en móvil, búsqueda sin tildes y CUIL formateado, cliente sin vehículo y selección dependiente');
};
