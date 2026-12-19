export function prepararFotos({ $, on, html, texto, API, escapar, fecha, vacio, consultar, esActual, mensaje, disponible, permiteFoto, actual, abrir, ejecutar, cerrar }) {
    const FORMATOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
    const MAXIMO_FOTO = 5 * 1024 * 1024;
    let fotoPreviewURL = null;
    // EVIDENCIA FOTOGRÁFICA

    function renderizarFotos(id, fotos) {
        texto('ordenFotosCantidad',
            `${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}`);

        html('ordenFotosGaleria', fotos.length ? fotos.map(f => {
            const url = `${API}/${encodeURIComponent(id)}/fotos/${encodeURIComponent(f.id)}/imagen`;

            return `
                <article class="orden-foto-card">
                    <a href="${escapar(url)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Ver fotografía completa">

                        <img src="${escapar(url)}"
                            alt="${escapar(f.descripcion || 'Evidencia fotográfica')}"
                            loading="lazy">
                    </a>

                    <div class="orden-foto-info">
                        <strong>${escapar(f.descripcion || 'Sin descripción')}</strong>
                        <span>${escapar(f.usuario)}</span>
                        <span>${escapar(fecha(f.creado_en))}</span>
                    </div>
                </article>`;
        }).join('') : vacio(
            'orden-fotos-vacio', 'Todavía no hay fotografías registradas.'
        ));
    }

    async function cargarFotos(id) {
        texto('ordenFotosCantidad', '—');

        html('ordenFotosGaleria',
            vacio('orden-fotos-vacio', 'Cargando fotografías...'));

        mensaje('ordenFotosMensaje');

        try {
            const fotos = await consultar(`/${id}/fotos`);

            if (esActual(id))
                renderizarFotos(id, fotos);

        } catch (error) {
            if (!esActual(id)) return;

            html('ordenFotosGaleria');
            mensaje('ordenFotosMensaje', error.message, true);
        }
    }

    function validarFoto(archivo) {
        if (!archivo)
            throw new Error('Seleccioná una fotografía.');

        if (!FORMATOS_FOTO.includes(archivo.type))
            throw new Error('Solo se permiten imágenes JPEG, PNG o WebP.');

        if (archivo.size > MAXIMO_FOTO)
            throw new Error('La fotografía supera los 5 MB.');

        if (!archivo.size)
            throw new Error('La fotografía está vacía.');
    }

    function limpiarPreviewFoto() {
        if (fotoPreviewURL) URL.revokeObjectURL(fotoPreviewURL);

        fotoPreviewURL = null;
        $('ordenFotoImagen').removeAttribute('src');
        $('ordenFotoPreview').hidden = true;
    }

    function limpiarFoto() {
        $('ordenFotoForm').reset();
        limpiarPreviewFoto();
        mensaje('ordenFotoMensaje');
    }

    on('ordenFotoArchivo', 'change', e => {
        limpiarPreviewFoto();
        mensaje('ordenFotoMensaje');

        const archivo = e.target.files[0];
        if (!archivo) return;

        try {
            validarFoto(archivo);

            fotoPreviewURL = URL.createObjectURL(archivo);

            $('ordenFotoImagen').src = fotoPreviewURL;
            $('ordenFotoPreview').hidden = false;

        } catch (error) {
            e.target.value = '';
            mensaje('ordenFotoMensaje', error.message, true);
        }
    });

    on('agregarFotoOrden', 'click', () => {
        if (!disponible() || !permiteFoto(actual())) return;

        limpiarFoto();
        abrir('ordenFotoModal');
    });

    on('ordenFotoForm', 'submit', e => {
        e.preventDefault();

        if (!disponible() || !permiteFoto(actual())) return;

        const id = actual().id;
        const form = e.currentTarget;

        ejecutar('ordenFotoMensaje', async () => {
            validarFoto(form.elements.foto.files[0]);

            await consultar(`/${id}/fotos`, 'POST', new FormData(form));

            cerrar('ordenFotoModal');
            await cargarFotos(id);

            if (!$('ordenFotosMensaje').classList.contains('error'))
                mensaje('ordenFotosMensaje', 'Fotografía guardada correctamente.');
        });
    });

    on('ordenFotoModal', 'close', limpiarFoto);

    return { cargarFotos };
}
