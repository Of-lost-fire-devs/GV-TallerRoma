'use strict';

const catalogo = document.querySelector('.catalogo-roma');
const formulario = catalogo?.querySelector('[data-seleccion]');
if (formulario) {
    const buscar = selector => catalogo.querySelector(selector);
    const elegidos = buscar('[data-elegidos]'), resultados = buscar('[data-resultados-lista]');
    const revisar = buscar('[data-revisar]'), contador = buscar('[data-contador]');
    const filtros = buscar('[data-filtros-elegidos]'), limpiar = buscar('[data-limpiar-catalogo]');
    const paginacion = buscar('[data-paginas]'), paginaInfo = buscar('[data-pagina]');
    const anterior = buscar('[data-anterior]'), siguiente = buscar('[data-siguiente]');
    const sinResultados = buscar('[data-sin-resultados]'), tituloResultados = buscar('#catalogo-resultados');
    const movil = matchMedia('(max-width: 650px)'), reducido = matchMedia('(prefers-reduced-motion: reduce)');
    const limite = Number(formulario.dataset.cupo);
    const fichas = [...formulario.querySelectorAll('[data-repuesto]')].map(ficha => ({
        ficha, casilla: ficha.querySelector('input[type=checkbox]'),
        texto: ficha.querySelector('[data-elegir-texto]'), orden: Number(ficha.dataset.orden)
    }));
    const orden = fichas.filter(x => x.orden >= 0).sort((a,b) => a.orden - b.orden);
    const seleccion = new Set(fichas.filter(x => x.casilla.checked));
    let pagina = 1;

    const refrescar = () => {
        const activos = orden.filter(x => !seleccion.has(x));
        const porPagina = movil.matches ? 10 : 30;
        const maximo = Math.max(1, Math.ceil(activos.length / porPagina));
        pagina = Math.min(pagina, maximo);
        const inicio = (pagina - 1) * porPagina;
        for (const [i, x] of activos.entries()) x.ficha.hidden = i < inicio || i >= inicio + porPagina;
        sinResultados.hidden = activos.length > 0;
        paginacion.hidden = maximo <= 1;
        anterior.disabled = pagina === 1;
        siguiente.disabled = pagina === maximo;
        paginaInfo.textContent = `Página ${pagina} de ${maximo}`;
    };

    const sincronizar = () => {
        contador.textContent = seleccion.size ? `${seleccion.size} de ${limite} repuestos seleccionados` : `Seleccioná hasta ${limite} repuestos`;
        revisar.disabled = !seleccion.size;
        for (const x of fichas) x.casilla.disabled = !x.casilla.checked && seleccion.size >= limite;
        const url = new URL(location.href);
        url.searchParams.delete('repuesto');
        const sinFiltro = new URLSearchParams();
        filtros.replaceChildren(...[...seleccion].map(x => {
            const campo = document.createElement('input');
            campo.type = 'hidden'; campo.name = 'repuesto'; campo.value = x.casilla.value;
            url.searchParams.append('repuesto', campo.value);
            sinFiltro.append('repuesto', campo.value);
            return campo;
        }));
        history.replaceState(history.state, '', url);
        limpiar.href = sinFiltro.size ? '/catalogo?' + sinFiltro : '/catalogo';
    };

    formulario.addEventListener('change', e => {
        const x = fichas.find(x => x.casilla === e.target);
        if (!x) return;
        const agregar = x.casilla.checked;
        if (agregar && seleccion.size >= limite) { x.casilla.checked = false; return; }
        const enfocado = document.activeElement === x.casilla, teclado = x.casilla.matches(':focus-visible');
        const antes = x.ficha.getBoundingClientRect();
        if (agregar) {
            seleccion.add(x);
            elegidos.append(x.ficha);
            x.ficha.hidden = false;
        } else {
            seleccion.delete(x);
            const vecino = orden.find(y => y.orden > x.orden && y.ficha.parentNode === resultados);
            resultados.insertBefore(x.ficha, vecino?.ficha || null);
            if (x.orden < 0) x.ficha.hidden = true;
            else pagina = 1 + Math.floor(orden.filter(y => !seleccion.has(y)).indexOf(x) / (movil.matches ? 10 : 30));
        }
        x.ficha.classList.toggle('ficha-elegida', agregar);
        x.ficha.querySelector('.catalogo-insignia').hidden = !agregar;
        x.ficha.querySelector('.catalogo-elegir-icono').textContent = agregar ? '−' : '+';
        x.texto.textContent = agregar ? 'Quitar de mi selección' : 'Agregar a mi selección';
        x.casilla.setAttribute('aria-label', x.texto.textContent + ': ' + x.ficha.querySelector('h3').textContent);
        refrescar();
        sincronizar();
        if (enfocado) (x.ficha.hidden ? tituloResultados : x.casilla).focus({preventScroll:!teclado});
        if (!x.ficha.hidden && !reducido.matches && x.ficha.animate) {
            const despues = x.ficha.getBoundingClientRect();
            x.ficha.getAnimations().forEach(animacion => animacion.cancel());
            const distancia = Math.max(-100, Math.min(100, antes.top - despues.top));
            x.ficha.animate([{ transform: `translateY(${distancia}px)`, opacity:.45 }, { transform:'none', opacity:1 }],
                { duration:240, easing:'ease-out' });
        }
    });
    const paginar = paso => {
        pagina += paso; refrescar();
        tituloResultados.focus({preventScroll:true});
        tituloResultados.scrollIntoView({block:'start',behavior:reducido.matches ? 'instant' : 'smooth'});
    };
    anterior.addEventListener('click', () => paginar(-1));
    siguiente.addEventListener('click', () => paginar(1));
    movil.addEventListener('change', () => { pagina = 1; refrescar(); });
    catalogo.classList.add('catalogo-listo');
    refrescar();
    sincronizar();
}
