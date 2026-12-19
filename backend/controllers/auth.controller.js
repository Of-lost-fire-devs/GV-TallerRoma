const Auth = require('../services/auth.service');
const User = require('../models/user.model');

const iniciarSesion = (req, id) => new Promise((resolve, reject) => {
    req.session.regenerate(error => {
        if (error) return reject(error);

        req.session.usuarioId = id;
        req.session.save(error => error ? reject(error) : resolve());
    });
});

exports.mostrar = (req, res) => {
    if (req.usuario?.rol === 'admin') return res.redirect('/admin');
    if (req.usuario?.rol === 'tecnico') return res.redirect('/tecnico');

    res.render('pages/login', {
        vista: 'login',
        error: null
    });
};

exports.login = async (req, res) => {
    try {
        const id = await Auth.autenticar(req.body);
        const usuario = await User.buscarPorId(id);

        if (!usuario || !['admin','tecnico'].includes(usuario.rol))
            throw Object.assign(new Error('Acceso no autorizado.'), { status: 403 });

        await iniciarSesion(req, id);
        res.redirect(usuario.rol === 'admin' ? '/admin' : '/tecnico');
    } catch (error) {
        const status = error.status || 500;

        if (status >= 500) console.error(error);

        res.status(status).render('pages/login', {
            vista: 'login',
            error: status < 500
                ? error.message
                : 'Ocurrió un error. Intentá nuevamente.'
        });
    }
};

exports.logout = (req, res, next) => {
    req.session.destroy(error => {
        if (error) return next(error);

        res.clearCookie('tallerroma.sid');
        res.redirect('/login');
    });
};