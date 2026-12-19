import { listado } from './presupuestos/listado.mjs';
import { modalPresupuesto } from './presupuestos/modal.mjs';

const modal = modalPresupuesto({ cargarPresupuestos: () => lista.cargarPresupuestos() });
const lista = listado(modal);
lista.cargarPresupuestos();
