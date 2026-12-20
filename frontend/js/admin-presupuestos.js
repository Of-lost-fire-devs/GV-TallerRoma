import { listado } from './presupuestos/listado.mjs';
import { modalPresupuesto } from './presupuestos/modal.mjs';

const modal = modalPresupuesto({ cargarPresupuestos: () => lista.cargarPresupuestos() });
const lista = listado(modal);
lista.cargarPresupuestos().then(() => {
    const id = Number(new URLSearchParams(location.search).get('solicitud'));
    if (Number.isSafeInteger(id) && id > 0) modal.abrirDetalle(id);
});
