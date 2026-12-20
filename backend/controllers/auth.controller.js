const Auth = require('../services/auth.service');
const User = require('../models/user.model');

const destinos = { admin:'/admin', tecnico:'/tecnico', cliente:'/cliente' };
const iniciarSesion = (req, id, version) => new Promise((resolve, reject) => {
    req.session.regenerate(error => {
        if (error) return reject(error);

        req.session.usuarioId = id;
        req.session.versionCredenciales = version;
        req.session.save(error => error ? reject(error) : resolve());
    });
});

exports.mostrar = (req, res) => {
    if (req.usuario && destinos[req.usuario.rol]) return res.redirect(destinos[req.usuario.rol]);
    res.set('Cache-Control','no-store');

    res.render('pages/login', {
        vista: 'login',
        error: null,
        correoActualizado: req.query.correo === 'actualizado',
        correoGuardado: req.query.correo === 'guardado',
        claveActualizada: req.query.clave === 'actualizada'
    });
};

exports.login = async (req, res) => {
    try {
        const { id, version } = await Auth.autenticar(req.body);
        const usuario = await User.buscarPorId(id);

        if (!usuario || !destinos[usuario.rol] || usuario.version_credenciales !== version)
            throw Object.assign(new Error('Acceso no autorizado.'), { status: 403 });

        await iniciarSesion(req, id, version);
        res.redirect(destinos[usuario.rol]);
    } catch (error) {
        const status = error.status || 500;

        if (status >= 500) console.error(error);

        res.set('Cache-Control','no-store').status(status).render('pages/login', {
            vista: 'login',
            claveActualizada: false,
            correoActualizado: false,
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