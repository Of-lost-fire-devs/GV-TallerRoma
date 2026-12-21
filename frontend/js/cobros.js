'use strict';

(() => {
    const f=document.querySelector('[data-cobros]');
    if (!f) return;
    const campo=n=>f.elements.namedItem(n), el=id=>document.getElementById('cobro-'+id);
    const orden=campo('orden_id'), monto=campo('monto'), metodo=campo('metodo'), tarjeta=campo('tipo_tarjeta');
    const buscador=el('buscar'), resultados=el('resultados'), carrito=el('carrito'), estado=el('busqueda-estado');
    const tabla=new Map(), moneda=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
    const max=999999999999n, venta=()=>!orden.value, pesos=n=>moneda.format(Number(n)/100);
    let busqueda, esperando;
    function importe(n) {
        let text=String(n).trim().replace(/^\$\s*/,'');
        if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text)) text=text.replace(/\./g,'');
        if (!/^\d{1,10}(?:[,.]\d{1,2})?$/.test(text)) return null;
        const [entero,decimales='']=text.split(/[,.]/);
        return BigInt(entero)*100n+BigInt(decimales.padEnd(2,'0'));
    }
    function total() {
        if (!venta()) return importe(orden.selectedOptions[0].dataset.saldo)??0n;
        return [...tabla.values()].reduce((acum,p)=>acum+(importe(p.precio)??0n)*BigInt(p.cantidad),0n);
    }
    function actualizar() {
        const normal=venta(), esTarjeta=metodo.value==='tarjeta', efectivo=metodo.value==='efectivo';
        el('productos').hidden=!normal;
        el('productos').querySelectorAll('input,button').forEach(x=>{x.disabled=!normal;});
        el('tarjeta').hidden=!esTarjeta;
        tarjeta.disabled=!esTarjeta;
        const t=total(), e=importe(monto.value);
        const diferencia=(e??t)-t;
        campo('total_visto').value=t>max ? '' : pesos(t);
        el('total').textContent=t>max ? 'Fuera de rango' : pesos(t);
        el('diferencia-etiqueta').textContent=diferencia<0n ? 'Falta cobrar' :
            (efectivo ? 'Diferencia / vuelto' : 'Diferencia');
        el('diferencia').textContent=pesos(diferencia<0n?-diferencia:diferencia);
        return { t,e,normal,efectivo };
    }
    function nodo(tag,texto) {
        const n=document.createElement(tag);
        n.textContent=texto;
        return n;
    }
    function boton(texto,accion) {
        const b=nodo('button',texto);
        b.type='button';
        b.addEventListener('click',accion);
        return b;
    }
    function nuevaLinea(p,cantidad) {
        const li=nodo('li',''), titulo=nodo('span',`${p.codigo} · ${p.nombre} · ${pesos(importe(p.precio)??0n)}`);
        const id=nodo('input',''), n=nodo('input','');
        id.type='hidden'; id.name='producto_id'; id.value=p.id;
        n.type='number'; n.name='cantidad'; n.min='1'; n.max=String(p.stock); n.value=String(cantidad); n.required=true;
        n.setAttribute('aria-label',`Cantidad de ${p.nombre}`);
        const entrada={...p,cantidad,input:n};
        tabla.set(p.id,entrada);
        n.addEventListener('input',()=>{
            if (n.validity.valid) entrada.cantidad=Number(n.value);
            actualizar();
        });
        li.append(titulo,id,n,boton('Quitar',()=>{tabla.delete(p.id);li.remove();actualizar();}));
        carrito.append(li);
    }
    function sumar(p) {
        const actual=tabla.get(p.id);
        if (!actual) nuevaLinea(p,1);
        else if (actual.cantidad<p.stock) {
            actual.cantidad++;
            actual.input.value=String(actual.cantidad);
        } else {
            estado.textContent=`Solo hay ${p.stock} disponibles de ${p.codigo}.`;
        }
        actualizar();
    }
    async function buscar() {
        const q=buscador.value.trim(), actual=new AbortController();
        busqueda?.abort();
        busqueda=actual;
        resultados.replaceChildren();
        estado.textContent=q ? 'Buscando…' : '';
        if (!q || !venta()) return;
        try {
            const r=await fetch(f.action+'/productos?'+new URLSearchParams({q}),{signal:actual.signal});
            if (!r.ok) throw new Error();
            const {productos}=await r.json();
            if (actual.signal.aborted) return;
            estado.textContent=productos.length ? '' : 'No hay productos disponibles con esa búsqueda.';
            for (const p of productos) {
                const li=nodo('li','');
                const titulo=nodo('span',`${p.codigo} · ${p.nombre} · ${pesos(importe(p.precio)??0n)} · Stock: ${p.stock}`);
                const b=boton('Agregar',()=>sumar(p));
                b.classList.add('roma-sumar');
                b.setAttribute('aria-label',`Agregar ${p.nombre}`);
                li.append(titulo,b);
                resultados.append(li);
            }
        } catch (_) {
            if (!actual.signal.aborted) estado.textContent='No se pudieron cargar los productos.';
        }
    }
    buscador.addEventListener('input',()=>{clearTimeout(esperando);esperando=setTimeout(buscar,220);});
    buscador.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(esperando);buscar();}});
    monto.addEventListener('input',()=>{monto.setCustomValidity('');actualizar();});
    monto.addEventListener('blur',()=>{const n=importe(monto.value);if(n!==null) monto.value=pesos(n);});
    orden.addEventListener('change',()=>{monto.setCustomValidity('');actualizar();});
    metodo.addEventListener('change',()=>{monto.setCustomValidity('');actualizar();});
    f.addEventListener('submit',e=>{
        const {t,e:entregado,normal,efectivo}=actualizar();
        let error='';
        if (normal&&!tabla.size) error='Agregá un producto para registrar la venta.';
        else if (t<=0n || t>max) error='El total no es válido.';
        else if (entregado===null||entregado<=0n) error='Ingresá un monto válido y mayor que cero.';
        else if (normal&&entregado<t) error='El monto no alcanza para cubrir la venta.';
        else if (!efectivo&&entregado>t) error='Solo el efectivo permite vuelto.';
        if (error) {
            e.preventDefault();
            monto.setCustomValidity(error);
            monto.reportValidity();
            monto.setCustomValidity('');
        }
    });
    actualizar();
})();
