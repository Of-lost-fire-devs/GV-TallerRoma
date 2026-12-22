'use strict';

const catalogo = document.querySelector('.catalogo-roma');
const formulario = catalogo?.querySelector('[data-seleccion]');
if (formulario) {
    const buscar = selector => catalogo.querySelector(selector);
    const resultados = buscar('[data-resultados-lista]');
    const revisar = buscar('[data-revisar]'), contador = buscar('[data-contador]');
    const camposConsulta = buscar('[data-campos-consulta]');
    const enlacePresupuesto = document.querySelector('[data-presupuesto-nav]');
    const dialogo = buscar('dialog'), tituloDetalle = buscar('#catalogo-dialogo-titulo');
    const cuerpoDetalle = buscar('[data-detalle-cuerpo]');
    const filtros = buscar('[data-filtros-elegidos]'), limpiar = buscar('[data-limpiar-catalogo]');
    const paginacion = buscar('[data-paginas]'), paginaInfo = buscar('[data-pagina]');
    const anterior = buscar('[data-anterior]'), siguiente = buscar('[data-siguiente]'), numeros = buscar('[data-numeros]');
    const sinResultados = buscar('[data-sin-resultados]'), tituloResultados = buscar('#catalogo-resultados');
    const movil = matchMedia('(max-width: 767px)'), reducido = matchMedia('(prefers-reduced-motion: reduce)');
    const limite = Number(formulario.dataset.cupo), maximaCantidad = Number(formulario.dataset.maxCantidad);
    const fichas = [...formulario.querySelectorAll('[data-repuesto]')].map(ficha => ({
        ficha, casilla: ficha.querySelector('input[type=checkbox]'),
        texto: ficha.querySelector('[data-elegir-texto]'), orden: Number(ficha.dataset.orden),
        cantidad: Number(ficha.dataset.cantidad), salida: ficha.querySelector('[data-cantidad-valor]'),
        menos: ficha.querySelector('[data-cantidad-paso="-1"]'), mas: ficha.querySelector('[data-cantidad-paso="1"]')
    }));
    const orden = fichas.filter(x => x.orden >= 0).sort((a,b) => a.orden - b.orden);
    const porCodigo = new Map(fichas.map(x=>[x.casilla.value,x]));
    const seleccion = new Set(new URL(location.href).searchParams.getAll('repuesto')
        .map(codigo=>porCodigo.get(codigo)).filter(x=>x?.casilla.checked));
    const activas = () => [
        ...[...seleccion].reverse().filter(x=>x.orden>=0), ...orden.filter(x=>!seleccion.has(x))
    ];
    let pagina = 1, abrirDetalle;
    const porPagina = () => movil.matches ? 10 : 30;
    const campoOculto = (name, value) => Object.assign(document.createElement('input'),{type:'hidden',name,value});
    const mostrarCantidad = x => {
        x.salida.value = String(x.cantidad);
        x.menos.disabled = x.cantidad <= 1;
        x.mas.disabled = x.cantidad >= maximaCantidad;
    };

    const refrescar = () => {
        const activos = activas();
        const tamano = porPagina();
        const maximo = Math.max(1, Math.ceil(activos.length / tamano));
        pagina = Math.min(pagina, maximo);
        const inicio = (pagina - 1) * tamano;
        let cursor = resultados.firstElementChild;
        for (const [i,x] of activos.entries()) {
            const ficha=x.ficha;
            if (ficha===cursor) cursor=cursor.nextElementSibling;
            else resultados.insertBefore(ficha,cursor);
            ficha.hidden=i<inicio || i>=inicio+tamano;
        }
        sinResultados.hidden = activos.length > 0;
        paginacion.hidden = maximo <= 1;
        anterior.disabled = pagina === 1;
        siguiente.disabled = pagina === maximo;
        paginaInfo.textContent = `Página ${pagina} de ${maximo}`;
        buscar('[data-resultados]').textContent = activos.length
            ? `Mostrando ${inicio+1}–${Math.min(inicio+tamano,activos.length)} de ${activos.length} ${activos.length === 1 ? 'repuesto encontrado' : 'repuestos encontrados'}`
            : 'Sin repuestos para mostrar';
        const visibles = new Set([1, maximo]);
        for (let n = Math.max(1,pagina-1); n <= Math.min(maximo,pagina+1); n++) visibles.add(n);
        if (maximo <= 5) for (let n=1; n<=maximo; n++) visibles.add(n);
        numeros.replaceChildren();
        let previa = 0;
        for (const n of [...visibles].sort((a,b)=>a-b)) {
            if (n > previa+1) numeros.append('…');
            const boton = document.createElement('button');
            boton.type='button'; boton.className='boton contorno'; boton.textContent=n;
            boton.setAttribute('aria-label',`Página ${n}`);
            if (n===pagina) boton.setAttribute('aria-current','page');
            boton.addEventListener('click',()=>paginar(n));
            numeros.append(boton); previa=n;
        }
    };

    const sincronizar = () => {
        contador.textContent = seleccion.size ? `${seleccion.size} de ${limite} repuestos seleccionados` : `Seleccioná hasta ${limite} repuestos`;
        revisar.disabled = !seleccion.size;
        for (const x of fichas) x.casilla.disabled = !x.casilla.checked && seleccion.size >= limite;
        const url = new URL(location.href), sinFiltro = new URLSearchParams();
        for (const clave of [...url.searchParams.keys()]) {
            if (clave==='repuesto' || clave.startsWith('cantidad_')) url.searchParams.delete(clave);
        }
        for (const x of seleccion) {
            sinFiltro.append('repuesto',x.casilla.value);
            if (x.cantidad > 1) {
                const clave = 'cantidad_' + x.casilla.value;
                sinFiltro.set(clave,String(x.cantidad));
            }
        }
        for (const [nombre, valor] of sinFiltro) url.searchParams.append(nombre,valor);
        filtros.replaceChildren(...[...sinFiltro].map(([nombre,valor])=>campoOculto(nombre,valor)));
        camposConsulta.replaceChildren(...[...sinFiltro].map(([nombre,valor])=>campoOculto(nombre,valor)));
        history.replaceState(history.state, '', url);
        const consulta = sinFiltro.size ? '?' + sinFiltro : '';
        limpiar.href = '/catalogo' + consulta;
        if (enlacePresupuesto) enlacePresupuesto.href = '/presupuesto' + consulta;
    };

    formulario.addEventListener('change', e => {
        const x = fichas.find(x => x.casilla === e.target);
        if (!x) return;
        const agregar = x.casilla.checked;
        if (agregar && seleccion.size >= limite) { x.casilla.checked = false; return; }
        const enfocado = document.activeElement === x.casilla;
        const antes = x.ficha.getBoundingClientRect();
        if (agregar) seleccion.add(x);
        else seleccion.delete(x);
        pagina = 1 + Math.floor(activas().indexOf(x) / porPagina());
        x.ficha.classList.toggle('ficha-elegida', agregar);
        x.ficha.querySelector('.catalogo-insignia').hidden = !agregar;
        x.texto.textContent = agregar ? 'Quitar de mi selección' : 'Agregar a mi selección';
        x.casilla.setAttribute('aria-label', x.texto.textContent + ': ' + x.ficha.querySelector('h3').textContent);
        refrescar();
        sincronizar();
        if (enfocado) x.casilla.focus({preventScroll:true});
        x.ficha.scrollIntoView({block:'nearest',behavior:reducido.matches ? 'instant' : 'smooth'});
        if (!x.ficha.hidden && !reducido.matches && x.ficha.animate) {
            const despues = x.ficha.getBoundingClientRect();
            x.ficha.getAnimations().forEach(animacion => animacion.cancel());
            const distancia = Math.max(-100, Math.min(100, antes.top - despues.top));
            x.ficha.animate([{ transform: `translateY(${distancia}px)`, opacity:.45 }, { transform:'none', opacity:1 }],
                { duration:240, easing:'ease-out' });
        }
    });
    const paginar = destino => {
        if (pagina === destino) return;
        pagina = destino; refrescar();
        tituloResultados.focus({preventScroll:true});
        tituloResultados.scrollIntoView({block:'start',behavior:reducido.matches ? 'instant' : 'smooth'});
    };
    anterior.addEventListener('click', () => paginar(pagina-1));
    siguiente.addEventListener('click', () => paginar(pagina+1));
    for (const x of fichas) {
        x.casilla.removeAttribute('name');
        mostrarCantidad(x);
        x.ficha.querySelector('.catalogo-cantidad').hidden = false;
        for (const boton of [x.menos, x.mas]) boton.addEventListener('click', () => {
            x.cantidad = Math.min(maximaCantidad,Math.max(1,x.cantidad+Number(boton.dataset.cantidadPaso)));
            mostrarCantidad(x);
            if (boton.disabled) (boton === x.menos ? x.mas : x.menos).focus({preventScroll:true});
            if (seleccion.has(x)) sincronizar();
        });
        const resumen = x.ficha.querySelector('summary');
        if (dialogo?.showModal) {
            resumen.setAttribute('aria-haspopup','dialog');
            resumen.addEventListener('click', e => {
                e.preventDefault();
                abrirDetalle=resumen;
                tituloDetalle.textContent=x.ficha.querySelector('h3').textContent;
                cuerpoDetalle.replaceChildren(x.ficha.querySelector('[data-especificaciones]').cloneNode(true));
                dialogo.showModal();
            });
        }
    }
    dialogo?.addEventListener('close',()=>abrirDetalle?.focus({preventScroll:true}));
    movil.addEventListener('change', () => { pagina = 1; refrescar(); });
    catalogo.classList.add('catalogo-listo');
    refrescar();
    sincronizar();
}
