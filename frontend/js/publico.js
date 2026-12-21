for (const imagen of document.querySelectorAll('.foto img')) {
    const ocultar = () => { imagen.hidden = true; };
    imagen.addEventListener('error', ocultar, { once: true });
    if (imagen.complete && !imagen.naturalWidth) ocultar();
}
for (const componente of document.querySelectorAll('[data-carrusel]')) {
    const lista = componente.querySelector('.renglon');
    const controles = componente.querySelector('.controles');
    if (!controles) continue;
    const [anterior, siguiente, pausa] = controles.querySelectorAll('button');
    const reducido = matchMedia('(prefers-reduced-motion: reduce)');
    const pulsados = new Set();
    let visible = false, pausado = false, espera = 0, frame = 0, ultimo = 0, resto = 0;
    const maximo = () => Math.max(0, lista.scrollWidth - lista.clientWidth);
    const actualizar = () => {
        controles.hidden = maximo() <= 2;
        pausa.hidden = reducido.matches;
        anterior.setAttribute('aria-disabled', lista.scrollLeft <= 2);
        siguiente.setAttribute('aria-disabled', lista.scrollLeft >= maximo() - 2);
        lista.toggleAttribute('data-autodesplazable', !reducido.matches);
    };
    const mover = ahora => {
        if (!pulsados.size && ahora >= espera) {
            resto += ultimo ? Math.min(ahora - ultimo, 50) * .045 : 0;
            const avance = Math.floor(resto);
            if (avance) {
                lista.scrollLeft = lista.scrollLeft >= maximo() - 1 ? 0 : lista.scrollLeft + avance;
                resto -= avance;
            }
        }
        ultimo = ahora;
        frame = requestAnimationFrame(mover);
    };
    const sincronizar = () => {
        actualizar();
        const activo = visible && !document.hidden && !reducido.matches && !pausado &&
            !controles.hidden && !componente.querySelector(':focus-visible:not(.pausa-carrusel)');
        if (activo && !frame) frame = requestAnimationFrame(mover);
        if (!activo && frame) {
            cancelAnimationFrame(frame);
            frame = ultimo = resto = 0;
        }
    };
    const esperar = (ms = 450) => { espera = performance.now() + ms; };
    lista.addEventListener('pointerdown', e => pulsados.add(e.pointerId), { passive: true });
    const soltar = e => { if (pulsados.delete(e.pointerId)) esperar(e.type === 'pointercancel' ? 900 : 160); };
    for (const evento of ['pointerup', 'pointercancel']) window.addEventListener(evento, soltar, true);
    window.addEventListener('blur', () => { pulsados.clear(); esperar(); });
    lista.addEventListener('wheel', () => esperar(), { passive: true });
    pausa.addEventListener('click', () => {
        pausado = !pausado;
        pausa.textContent = pausado ? 'Reanudar' : 'Pausar';
        sincronizar();
    });
    for (const [boton, direccion] of [[anterior, -1], [siguiente, 1]]) {
        boton.addEventListener('click', () => {
            if (boton.getAttribute('aria-disabled') === 'true') return;
            esperar(1500);
            const paso = lista.children[1].offsetLeft - lista.children[0].offsetLeft;
            lista.scrollBy({ left: direccion * paso, behavior: reducido.matches ? 'instant' : 'smooth' });
        });
    }
    lista.addEventListener('scroll', actualizar, { passive: true });
    for (const evento of ['focusin', 'focusout', 'keydown', 'pointerdown']) {
        componente.addEventListener(evento, () => requestAnimationFrame(sincronizar));
    }
    reducido.addEventListener('change', sincronizar);
    document.addEventListener('visibilitychange', sincronizar);
    new ResizeObserver(sincronizar).observe(lista);
    new IntersectionObserver(([entrada]) => { visible = entrada.isIntersecting; sincronizar(); })
        .observe(lista);
    sincronizar();
}
for (const form of document.querySelectorAll('[data-seleccion]')) {
    const casillas = [...form.querySelectorAll('input[type=checkbox]')];
    const contador = form.querySelector('[data-contador]');
    const actualizar = () => {
        const n = casillas.filter(c => c.checked).length;
        contador.textContent = n ? `${n} de 10 repuestos seleccionados` : 'Seleccioná hasta 10 repuestos';
        for (const c of casillas) c.disabled = !c.checked && n >= 10;
    };
    form.addEventListener('change', actualizar);
    actualizar();
}
