'use strict';

const alta = document.querySelector('[data-activar-ficha]');
if (alta) {
    const cliente=alta.elements.cliente_id, vehiculo=alta.elements.vehiculo_cliente_id;
    const filtrar = () => {
        for (const option of vehiculo.options) {
            option.hidden = Boolean(option.value && option.dataset.cliente!==cliente.value);
            option.disabled=option.hidden;
        }
        if (vehiculo.selectedOptions[0]?.disabled) vehiculo.value='';
    };
    cliente.addEventListener('change',filtrar);
    filtrar();
}
for (const form of document.querySelectorAll('[data-pago-mensual]')) {
    const metodo=form.elements.metodo, tipo=form.elements.tipo_tarjeta;
    const ajustar = () => {
        tipo.disabled=metodo.value!=='tarjeta';
        tipo.required=!tipo.disabled;
        tipo.closest('label').hidden=tipo.disabled;
    };
    metodo.addEventListener('change',ajustar);
    ajustar();
}
