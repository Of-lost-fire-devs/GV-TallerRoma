const Auth = require('../services/auth.service');
const User = require('../models/user.model');

const destino = usuario =>
    usuario.rol === 'admin' ? '/admin' : '/mi-cuenta';

const iniciarSesion = (req, id) => new Promise((resolve, reject) => {
    req.session.regenerate(error => {
        if (error) return reject(error);

        req.session.usuarioId = id;
        req.session.save(error => error ? reject(error) : resolve());
    });
});

const mostrarError = (res, error, vista) => {
    if (error.status !== 400) console.error(error);

    res.status(error.status || 500).render('pages/login', {
        vista,
        error: error.status === 400
            ? error.message
            : 'Ocurrió un error. Intentá nuevamente.'
    });
};

exports.mostrar = (req, res) => {
    if (req.usuario)
        return res.redirect(destino(req.usuario));

    res.render('pages/login', {
        vista: req.path === '/registro' ? 'registro' : 'login',
        error: null
    });
};

exports.registrar = async (req, res) => {
    try {
        const usuario = await Auth.registrar(req.body);

        await iniciarSesion(req, usuario.id);

        res.redirect(destino(usuario));

    } catch (error) {
        mostrarError(res, error, 'registro');
    }
};

exports.login = async (req, res) => {
    try {
        const id = await Auth.autenticar(req.body);
        const usuario = await User.buscarPorId(id);

        if (!usuario)
            return res.status(403).send('Cuenta no disponible.');

        await iniciarSesion(req, id);

        res.redirect(destino(usuario));

    } catch (error) {
        mostrarError(res, error, 'login');
    }
};

exports.logout = (req, res, next) => {
    req.session.destroy(error => {
        if (error) return next(error);

        res.clearCookie('blacksteel.sid');
        res.redirect('/');
    });
};