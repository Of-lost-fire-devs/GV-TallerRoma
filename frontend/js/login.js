document.querySelectorAll('.ver-password').forEach(boton => {
    boton.addEventListener('click', () => {
        const input = boton.closest('.input-grupo').querySelector('input');
        const visible = input.type === 'password';

        input.type = visible ? 'text' : 'password';
        boton.textContent = visible ? 'Ocultar' : 'Ver';
        boton.setAttribute('aria-pressed', String(visible));
        boton.setAttribute('aria-label',
            visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
    });
});