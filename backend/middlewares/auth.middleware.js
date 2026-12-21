const crypto = require('crypto');
const User = require('../models/user.model');

exports.cargarUsuario = async (req, res, next) => {
    const id = req.session.usuarioId;

    req.usuario = id ? await User.buscarPorId(id) : null;

    if (req.usuario && req.session.versionCredenciales !== req.usuario.version_credenciales)
        req.usuario = null;

    if (id && !req.usuario) {
        delete req.session.usuarioId;
        delete req.session.versionCredenciales;
    }

    res.locals.usuario = req.usuario;
    next();
};

exports.prepararCSRF = (req, res, next) => {
    req.session.csrf ||= crypto.randomBytes(32).toString('hex');
    res.locals.csrf = req.session.csrf;
    next();
};

exports.validarCSRF = (req, res, next) => {
    if (!req.body?._csrf || req.body._csrf !== req.session.csrf)
        return res.status(403).send('Solicitud no válida. Recargá la página.');

    next();
};

exports.requerirSesion = (req, res, next) => {
    if (!req.usuario) return res.redirect('/login');

    next();
};

exports.requerirAdmin = (req, res, next) => {
    if (req.usuario?.rol !== 'admin')
        return res.status(403).send('Acceso no autorizado.');

    next();
};

exports.requerirCliente = (req, res, next) => {
    if (req.usuario?.rol !== 'cliente')
        return res.status(403).send('Acceso no autorizado.');

    next();
};
