const clave = 'taller-roma:orden-estimacion';
const moneda=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
const etiqueta=p=>`#${p.id} · ${moneda.format(p.total)} en repuestos`+
    (['pendiente','en_revision'].includes(p.estado)?' (provisorio)':'')+
    (p.nota?` · ${p.nota}`:'');
const unidades = v => Math.round(Number(v)*100);

export function prepararEstimacion(form, consultar) {
    const campos=form.elements;
    const sesion=document.querySelector('meta[name="csrf-token"]').content;
    const {presupuesto_id:selector, vehiculo_cliente_id:vehiculo, mano_obra:manoObra, costo_estimado:total}=campos;
    const aviso=document.getElementById('ordenPresupuestoAviso');
    const crear=document.getElementById('ordenCrearPresupuesto');
    let lista=[], secuencia=0, totalManual='0', vinculado=false;
    const informar=()=> {
        const p=lista.find(uno=>String(uno.id)===selector.value);
        if (p) {
            if (!vinculado) totalManual=total.value;
            total.readOnly=true;
            vinculado=true;
            total.value=((unidades(manoObra.value)+unidades(p.total))/100).toFixed(2);
            aviso.textContent=`Revisión + ${moneda.format(p.total)} en repuestos. `+
                (['pendiente','en_revision'].includes(p.estado)?'Presupuesto provisorio. ':'')+
                'El importe se guarda como estimación; no reserva stock ni registra un cobro.';
        } else {
            if (vinculado) total.value=totalManual;
            total.readOnly=false;
            vinculado=false;
            aviso.textContent=lista.length?'Elegí un presupuesto o ingresá el total manualmente.'
                :'Este cliente no tiene presupuestos disponibles para esta orden.';
        }
    };
    async function cargar(elegido = '') {
        const turno=++secuencia;
        const unidad=vehiculo.value, orden=campos.id.value;
        lista=[];
        selector.replaceChildren(new Option('Sin seleccionar · ingresar total manualmente',''));
        selector.disabled=true;
        if (vinculado) total.value=totalManual;
        vinculado=false; total.readOnly=false;
        crear.hidden=!unidad;
        if (!unidad) { aviso.textContent='Elegí una unidad para buscar sus presupuestos.'; return; }
        const params=new URLSearchParams({unidad});
        if (orden) params.set('orden',orden);
        crear.href='/admin/presupuestos/nuevo?'+params;
        aviso.textContent='Buscando presupuestos…';
        try {
            params.delete('unidad'); params.set('vehiculo',unidad);
            const datos=await consultar('/presupuestos?'+params);
            if (turno!==secuencia) return;
            lista=datos;
            for(const p of lista) selector.add(new Option(etiqueta(p),p.id));
            selector.disabled=!lista.length;
            if (elegido && lista.some(p=>String(p.id)===String(elegido))) selector.value=elegido;
            informar();
            if (elegido && !selector.value)
                aviso.textContent='Ese presupuesto no está disponible. Conservamos los datos de la orden.';
        } catch {
            if (turno===secuencia) aviso.textContent='No se pudieron cargar los presupuestos. Probá volver a elegir la unidad.';
        }
    }
    selector.addEventListener('change',informar);
    manoObra.addEventListener('input',()=>{ if (vinculado) informar(); });
    vehiculo.addEventListener('change',()=>void cargar());
    function guardar() {
        try {
            sessionStorage.setItem(clave,JSON.stringify({sesion,borrador:{...Object.fromEntries(new FormData(form)),
                vehiculo_cliente_id:vehiculo.value,costo_estimado:vinculado?totalManual:total.value}}));
            return true;
        } catch {
            aviso.textContent='El navegador no pudo conservar el borrador de esta orden.';
            return false;
        }
    }
    crear.addEventListener('click',e=>{ if (!guardar()) e.preventDefault(); });
    return {
        guardar,
        abrir(draft,elegido) {
            vinculado=false; total.readOnly=false;
            if (draft) Object.entries(draft).forEach(([name,value])=>{
                if (name!=='presupuesto_id' && campos.namedItem(name)) campos.namedItem(name).value=value;
            });
            return cargar(elegido || draft?.presupuesto_id);
        },
        recuperar() {
            try {
                const guardado=JSON.parse(sessionStorage.getItem(clave));
                return guardado?.sesion===sesion ? guardado.borrador : null;
            }
            catch { return null; }
        },
        limpiar() { try { sessionStorage.removeItem(clave); } catch {} }
    };
}
