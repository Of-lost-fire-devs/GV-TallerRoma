'use strict';

const porId = id => document.getElementById(id);
const cliente = porId('clientePresupuesto'), orden = porId('ordenPresupuesto');
const renglones = porId('renglones'), anadir = porId('anadirRenglon');
const mensaje = porId('presupuestoRenglonesMensaje');

function filtrarOrdenes() {
    for (const opcion of orden.options) {
        opcion.disabled = opcion.hidden = Boolean(opcion.value && opcion.dataset.cliente !== cliente.value);
    }
    if (orden.selectedOptions[0]?.disabled) orden.value = '';
}

function validarRepuestos() {
    const registrados = new Set();
    for (const campo of renglones.querySelectorAll('select[name="codigo"]')) {
        const duplicado = campo.value && registrados.has(campo.value);
        campo.setCustomValidity(duplicado ? 'Este repuesto ya está en otra línea.' : '');
        if (campo.value) registrados.add(campo.value);
    }
    anadir.disabled = renglones.children.length >= 100;
}

cliente.addEventListener('change', filtrarOrdenes);
renglones.addEventListener('change', validarRepuestos);
anadir.addEventListener('click', () => {
    if (anadir.disabled) return;
    renglones.append(porId('renglonNuevo').content.cloneNode(true));
    validarRepuestos();
    renglones.lastElementChild.querySelector('select').focus();
    mensaje.textContent = `Repuestos en el presupuesto: ${renglones.children.length}.`;
});
renglones.addEventListener('click', e => {
    if (!e.target.closest('[data-quitar]')) return;
    e.target.closest('.op-renglon').remove();
    validarRepuestos();
    anadir.focus();
    mensaje.textContent = `Repuestos en el presupuesto: ${renglones.children.length}.`;
});
filtrarOrdenes();
validarRepuestos();
