(() => {
    const form = document.querySelector('#vidriera-lote');
    const clave = 'roma-vidriera:' + form.dataset.usuario;
    const limite = Number(form.dataset.cupo);
    const inicial = Number(form.dataset.destacados);
    const campos = [...form.querySelectorAll('select[data-producto]')];
    const resumen = form.querySelector('[data-vidriera-resumen]');
    const error = form.querySelector('[data-vidriera-error]');
    const descartar = form.querySelector('[data-vidriera-descartar]');
    const guardar = form.querySelector('button[type=submit]');
    let cambios = {};
    try {
        if (form.dataset.guardado === '1') {
            sessionStorage.removeItem(clave);
            const url = new URL(window.location.href);
            url.searchParams.delete('guardado');
            history.replaceState(history.state,'',url);
        }
        cambios = JSON.parse(sessionStorage.getItem(clave) || '{}') || {};
    } catch {}
    const lista = () => Object.values(cambios);
    const contar = () => lista().reduce((n,c) =>
        n + Number(c.visibilidad === 'destacado') - Number(c.desde === 'destacado'),inicial);
    const avisar = mensaje => {
        error.textContent = mensaje;
        error.hidden = !mensaje;
    };
    function refrescar() {
        const cantidad = lista().length;
        resumen.textContent = `${contar()} de ${limite} lugares ocupados. ${cantidad} cambios sin guardar.`;
        guardar.disabled = !cantidad || contar() > limite || cantidad > 500;
        descartar.hidden = !cantidad;
        try { sessionStorage.setItem(clave,JSON.stringify(cambios)); } catch {}
    }
    for (const campo of campos) {
        const {producto,original} = campo.dataset;
        campo.value = cambios[producto]?.visibilidad ?? original;
        campo.addEventListener('change',() => {
            const previo = cambios[producto];
            const desde = previo?.desde ?? original;
            if (campo.value === desde) delete cambios[producto];
            else cambios[producto] = {id:Number(producto),desde,visibilidad:campo.value};
            if ((contar() > limite && campo.value === 'destacado') || lista().length > 500) {
                if (previo) cambios[producto] = previo;
                else delete cambios[producto];
                campo.value = previo?.visibilidad ?? original;
                avisar('El carrusel admite hasta ocho destacados; el catálogo no tiene ese límite. Guardá como máximo 500 cambios por vez.');
            } else avisar('');
            refrescar();
        });
    }
    descartar.addEventListener('click', () => {
        cambios = {};
        campos.forEach(campo => { campo.value = campo.dataset.original; });
        avisar('');
        refrescar();
    });
    form.addEventListener('submit',evento => {
        if (guardar.disabled) evento.preventDefault();
        else form.elements.cambios.value = JSON.stringify(lista());
    });
    window.addEventListener('pageshow',evento => {
        if (evento.persisted) window.location.reload();
    });
    refrescar();
})();
