'use strict';

const altaAsistencia = document.querySelector('[data-alta-asistencia]');
if (altaAsistencia) {
    const buscar = altaAsistencia.querySelector('[data-buscar-cliente]');
    const cliente = altaAsistencia.elements.cliente_id;
    const vehiculo = altaAsistencia.elements.vehiculo_cliente_id;
    const aviso = altaAsistencia.querySelector('#asistenciaVehiculoAviso');
    const guardar = altaAsistencia.querySelector('button');
    const [inicial, ...clientes] = cliente.options;
    const unidades = new Map();
    for (const opcion of altaAsistencia.querySelector('template').content.querySelectorAll('option')) {
        const id = opcion.dataset.cliente;
        if (!unidades.has(id)) unidades.set(id, []);
        unidades.get(id).push(opcion);
    }

    const normalizar = texto => texto.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
    const actualizarVehiculos = () => {
        const lista = unidades.get(cliente.value) ?? [];
        const sinVehiculo = Boolean(cliente.value && !lista.length);
        vehiculo.replaceChildren(new Option(cliente.value ? 'Elegí un vehículo' : 'Elegí un cliente primero',''),
            ...lista.map(opcion => opcion.cloneNode(true)));
        vehiculo.disabled = !lista.length;
        aviso.textContent = sinVehiculo ? 'No hay vehículos registrados para este cliente.' : '';
        guardar.disabled = true;
    };
    buscar.addEventListener('input', () => {
        const texto = normalizar(buscar.value);
        const documento = /^[\d.\s-]+$/.test(texto) ? texto.replace(/\D/g,'') : '';
        const resultados = clientes.filter(opcion => normalizar(opcion.text).includes(texto) ||
            (documento && opcion.dataset.documento.replace(/\D/g,'').includes(documento)));
        const elegido = cliente.value;
        inicial.text = resultados.length ? 'Elegí un cliente' : 'No se encontraron clientes';
        cliente.replaceChildren(inicial,...resultados);
        cliente.value = resultados.some(opcion => opcion.value === elegido) ? elegido : '';
        if (cliente.value !== elegido) actualizarVehiculos();
    });
    cliente.addEventListener('change',actualizarVehiculos);
    vehiculo.addEventListener('change',() => { guardar.disabled = !vehiculo.value; });
    actualizarVehiculos();
}
