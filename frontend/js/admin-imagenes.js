'use strict';

let archivoImagen = null;
let urlTemporalImagen = null;

const mostrarImagen = ruta => {
    const vista = $('imagenVistaPrevia');

    vista.hidden = !ruta;
    $('imagenPlaceholder').hidden = Boolean(ruta);
    $('quitarImagen').hidden = !ruta;

    if (ruta)
        vista.src = ruta;
    else
        vista.removeAttribute('src');
};

const liberarImagenTemporal = () => {
    if (urlTemporalImagen) {
        URL.revokeObjectURL(urlTemporalImagen);
        urlTemporalImagen = null;
    }
};

const prepararImagen = (ruta = '') => {
    liberarImagenTemporal();

    archivoImagen = null;

    $('productoArchivo').value = '';
    $('productoImagen').value = ruta;
    $('imagenMensaje').textContent = '';

    mostrarImagen(ruta);
};

$('seleccionarImagen').addEventListener('click', () => {
    if (!guardandoProducto)
        $('productoArchivo').click();
});

$('productoArchivo').addEventListener('change', evento => {
    const archivo = evento.target.files[0];

    if (!archivo || guardandoProducto) return;

    const formatos = [
        'image/jpeg',
        'image/png',
        'image/webp'
    ];

    if (!formatos.includes(archivo.type)) {
        $('imagenMensaje').textContent =
            'Seleccioná una imagen JPG, PNG o WEBP.';

        evento.target.value = '';
        return;
    }

    if (archivo.size > 5 * 1024 * 1024) {
        $('imagenMensaje').textContent =
            'La imagen supera los 5 MB.';

        evento.target.value = '';
        return;
    }

    liberarImagenTemporal();

    archivoImagen = archivo;
    urlTemporalImagen = URL.createObjectURL(archivo);

    $('imagenMensaje').textContent = '';

    mostrarImagen(urlTemporalImagen);
});

$('quitarImagen').addEventListener('click', () => {
    if (!guardandoProducto)
        prepararImagen();
});

$('imagenVistaPrevia').addEventListener('error', () => {
    $('imagenMensaje').textContent =
        'No se pudo visualizar la imagen.';
});

modalProducto.addEventListener('close', () => {
    liberarImagenTemporal();
    archivoImagen = null;
});

const subirImagenProducto = async () => {
    if (!archivoImagen)
        return $('productoImagen').value;

    const datos = new FormData();

    datos.append('imagen', archivoImagen);
    datos.append('_csrf', csrf);

    const respuesta = await fetch('/admin/api/imagenes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json'
        },
        body: datos
    });

    if (respuesta.redirected) {
        window.location.href = '/login';
        throw new Error('La sesión ha expirado.');
    }

    if (respuesta.status === 403)
        throw new Error('Acceso denegado. Recargá la página.');

    if (!respuesta.headers.get('content-type')
        ?.includes('application/json'))
        throw new Error('Respuesta inesperada del servidor.');

    const resultado = await respuesta.json();

    if (!respuesta.ok || !resultado.ok)
        throw new Error(
            resultado.mensaje || 'No se pudo subir la imagen.'
        );

    const ruta = resultado.datos.imagen;

    prepararImagen(ruta);

    return ruta;
};