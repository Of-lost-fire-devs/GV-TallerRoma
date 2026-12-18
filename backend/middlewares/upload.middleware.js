const multer = require('multer');

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 1,
        parts: 2
    },

    fileFilter: (req, file, callback) => {
        const permitidos = [
            'image/jpeg',
            'image/png',
            'image/webp'
        ];

        if (!permitidos.includes(file.mimetype))
            return callback(
                new Error('Solo se permiten imágenes JPG, PNG y WEBP.')
            );

        callback(null, true);
    }
}).single('imagen');

exports.recibirImagen = (req, res, next) => {
    upload(req, res, error => {
        if (!error) return next();

        const mensaje = error.code === 'LIMIT_FILE_SIZE'
            ? 'La imagen no puede superar los 5 MB.'
            : error.message;

        return res.status(400).json({
            ok: false,
            mensaje
        });
    });
};