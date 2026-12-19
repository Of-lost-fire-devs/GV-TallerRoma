export async function consultar(url, metodo = 'GET', datos = null) {
    const opciones = {
        method: metodo,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' }
    };

    if (metodo !== 'GET') {
        const csrf = document.querySelector('meta[name="csrf-token"]')?.content;

        if (!csrf) throw new Error('No se encontró el token de seguridad.');

        opciones.headers['Content-Type'] = 'application/json';
        opciones.body = JSON.stringify({ ...datos, _csrf: csrf });
    }

    const respuesta = await fetch(url, opciones);

    if (respuesta.redirected || respuesta.status === 401) {
        window.location.href = '/login';
        throw new Error('La sesión ha expirado.');
    }

    if (respuesta.status === 403) {
        throw new Error('Acceso no autorizado o sesión de seguridad inválida.');
    }

    const resultado = await respuesta.json().catch(() => null);

    if (!respuesta.ok || !resultado?.ok) {
        throw new Error(resultado?.mensaje || 'No se pudo realizar la operación.');
    }

    return resultado.datos;
}
