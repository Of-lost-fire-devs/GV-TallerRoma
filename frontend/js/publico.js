for (const imagen of document.querySelectorAll('.foto img')) {
    const ocultar = () => { imagen.hidden = true; };
    imagen.addEventListener('error', ocultar, { once: true });
    if (imagen.complete && !imagen.naturalWidth) ocultar();
}
for (const componente of document.querySelectorAll('[data-carrusel]')) {
    const lista = componente.querySelector('.renglon');
    const controles = componente.querySelector('.controles');
    if (!controles) continue;
    const [anterior, siguiente] = controles.querySelectorAll('button');
    const actualizar = () => {
        controles.hidden = lista.scrollWidth <= lista.clientWidth + 2;
        anterior.setAttribute('aria-disabled', lista.scrollLeft <= 2);
        siguiente.setAttribute('aria-disabled', lista.scrollLeft + lista.clientWidth >= lista.scrollWidth - 2);
    };
    for (const [boton, direccion] of [[anterior, -1], [siguiente, 1]]) {
        boton.addEventListener('click', () => {
            if (boton.getAttribute('aria-disabled') === 'true') return;
            const paso = lista.children[1].offsetLeft - lista.children[0].offsetLeft;
            lista.scrollBy({ left: direccion * paso,
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
        });
    }
    lista.addEventListener('scroll', actualizar, { passive: true });
    new ResizeObserver(actualizar).observe(lista);
    actualizar();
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
