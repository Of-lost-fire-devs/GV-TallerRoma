export function prepararSelectorUnidad(form, normalizar) {
    const contenedor = form.querySelector('#ordenBuscarCliente');
    const entrada = contenedor.querySelector('input');
    const resultado = contenedor.querySelector('[role=status]');
    const select = form.elements.vehiculo_cliente_id;
    let unidades = [];

    const digitos = valor => String(valor ?? '').replace(/\D/g, '');

    function renderizar(seleccion = select.value) {
        const consulta = normalizar(entrada.value);
        const numero = /^[\d.\-\s]+$/.test(consulta) ? digitos(consulta) : '';
        const visibles = unidades.filter(u => !consulta ||
            normalizar(u.cliente).includes(consulta) ||
            (numero && digitos(u.cliente_documento).includes(numero)));

        select.replaceChildren(new Option('Seleccionar unidad', ''), ...visibles.map(u =>
            new Option(`${u.cliente} — ${u.marca} ${u.modelo} (${u.patente || u.numero_serie || 'Sin patente'})`, u.id)));
        select.value = visibles.some(u => String(u.id) === String(seleccion)) ? seleccion : '';
        resultado.textContent = visibles.length
            ? `${visibles.length} ${visibles.length === 1 ? 'unidad disponible' : 'unidades disponibles'}.`
            : consulta ? 'No hay unidades para esa búsqueda.' : 'No hay unidades activas registradas.';
    }

    function refrescar() {
        const previa=select.value;
        renderizar(previa);
        if (previa!==select.value) select.dispatchEvent(new Event('change'));
    }
    entrada.addEventListener('input',refrescar);
    return {
        iniciar(datos, vehiculo) {
            contenedor.hidden = vehiculo != null;
            entrada.value = '';
            unidades = datos;
            renderizar(vehiculo);
        },
        actualizar(datos) {
            unidades = datos;
            refrescar();
        }
    };
}
