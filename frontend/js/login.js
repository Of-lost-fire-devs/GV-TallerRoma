const contenedor = document.querySelector('.login-container');

contenedor.addEventListener('click', e => {
    const boton = e.target.closest('button');

    if (!boton) return;

    if (boton.dataset.form) {
        contenedor.querySelectorAll('[data-panel]').forEach(panel => {
            panel.hidden = panel.dataset.panel !== boton.dataset.form;
        });

        contenedor.querySelector('.login-error')?.remove();
    }

    if (boton.classList.contains('ver-password')) {
        const input = boton.previousElementSibling;
        const mostrar = input.type === 'password';

        input.type = mostrar ? 'text' : 'password';
        boton.textContent = mostrar ? 'Ocultar' : 'Ver';

        boton.setAttribute('aria-label',
            mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña');
    }
});