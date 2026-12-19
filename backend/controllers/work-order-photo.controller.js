const Photo = require('../services/work-order-photo.service');
const { responder } = require('../utils/http');

exports.listar = responder(req =>
    Photo.listar(
        req.params.id,
        req.usuario
    )
);

exports.crear = responder(req =>
    Photo.crear(
        req.params.id,
        req.file,
        req.body.descripcion,
        req.usuario
    ),
    201
);

exports.imagen = async (req, res, next) => {
    try {
        const archivo = await Photo.obtenerArchivo(
            req.params.id,
            req.params.fotoId,
            req.usuario
        );

        res.set({
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff'
        });

        res.type('webp');

        res.sendFile(archivo, error => {
            if (error) next(error);
        });

    } catch (error) {
        res.status(error.status || 500).json({
            ok: false,
            mensaje: error.status
                ? error.message
                : 'No se pudo obtener la fotografía.'
        });
    }
};