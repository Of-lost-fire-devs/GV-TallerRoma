const Image = require('../services/image.service');
const { responder } = require('../utils/http');

exports.subir = responder(
    req => Image.guardar(req.file),
    201
);