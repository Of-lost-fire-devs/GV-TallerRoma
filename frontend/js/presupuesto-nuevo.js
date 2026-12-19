'use strict';

const porId = id => document.getElementById(id);
const cliente = porId('clientePresupuesto'), orden = porId('ordenPresupuesto'), renglones = porId('renglones');
function filtrarOrdenes() {
    for (const opcion of orden.options)
        opcion.hidden = Boolean(opcion.value && opcion.dataset.cliente !== cliente.value);
    if (orden.selectedOptions[0]?.hidden) orden.value = '';
}
cliente.addEventListener('change', filtrarOrdenes);
filtrarOrdenes();
porId('anadirRenglon').addEventListener('click', () => {
    if (renglones.children.length >= 100) return;
    renglones.append(porId('renglonNuevo').content.cloneNode(true));
    renglones.lastElementChild.querySelector('select').focus();
});
renglones.addEventListener('click', e => {
    if (!e.target.closest('[data-quitar]')) return;
    e.target.closest('.op-renglon').remove();
    porId('anadirRenglon').focus();
});
