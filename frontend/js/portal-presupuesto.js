const form = document.getElementById('solicitar-presupuesto');

if (form) {
    const agregar = document.getElementById('agregar-repuesto');
    const plantilla = document.getElementById('plantilla-repuesto');
    const limite = 10;
    let filas = form.querySelectorAll('fieldset').length;
    agregar.hidden = filas >= limite;
    form.addEventListener('input', () => {
        const registrados = new Set();
        for (const campo of form.querySelectorAll('input[name=codigo]')) {
            const codigo = campo.value.trim().toUpperCase();
            const duplicado = codigo && registrados.has(codigo);
            campo.setCustomValidity(duplicado ? 'Este repuesto ya está en otra línea.' : '');
            if (codigo) registrados.add(codigo);
        }
    });
    agregar.addEventListener('click', () => {
        if (filas >= limite) return;
        const fila = plantilla.content.firstElementChild.cloneNode(true);
        fila.querySelector('legend').textContent = 'Repuesto ' + ++filas;
        plantilla.before(fila);
        fila.querySelector('input').focus();
        agregar.hidden = filas >= limite;
    });
}
