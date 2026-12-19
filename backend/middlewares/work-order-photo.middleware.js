const multer = require('multer');

const formatos = [
    'image/jpeg',
    'image/png',
    'image/webp'
];

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 2,
        fieldSize: 4096,
        parts: 3
    },

    fileFilter: (req, file, callback) => {
        if (!formatos.includes(file.mimetype)) {
            const error = new Error(
                'Solo se permiten imágenes JPEG, PNG o WebP.'
            );

            error.status = 400;

            return callback(error);
        }

        callback(null, true);
    }
}).single('foto');

exports.cargarFoto = (req, res, next) => {
    upload(req, res, error => {
        if (!error) return next();

        const excedido = error.code === 'LIMIT_FILE_SIZE';

        res.status(excedido ? 413 : 400).json({
            ok: false,
            mensaje: excedido
                ? 'La fotografía supera los 5 MB.'
                : 'No se pudo cargar la fotografía. Verificá el formato y los campos enviados.'
        });
    });
};