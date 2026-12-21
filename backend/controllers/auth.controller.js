const Auth = require('../services/auth.service');
const User = require('../models/user.model');
const cuentas = require('../models/portal-account.model');
const catalogo = require('../models/catalogo-publico.model');

const destinos = { admin:'/admin', tecnico:'/tecnico', cliente:'/cliente' };
const iniciarSesion = (req, id, version) => new Promise((resolve, reject) => {
    req.session.regenerate(error => {
        if (error) return reject(error);

        req.session.usuarioId = id;
        req.session.versionCredenciales = version;
        req.session.save(error => error ? reject(error) : resolve());
    });
});

const destinoCliente = seleccion => '/cliente/presupuestos/nuevo?' + catalogo.parametros(seleccion);
exports.mostrar = async (req, res) => {
    const seleccion = await catalogo.seleccion(req.query.repuesto);
    if (req.usuario && destinos[req.usuario.rol]) return res.redirect(
        seleccion.length && req.usuario.rol === 'cliente' ? destinoCliente(seleccion) : destinos[req.usuario.rol]);
    res.set('Cache-Control','no-store');

    res.render('pages/login', {
        vista: 'login',
        seleccion,
        error: null,
        correoActualizado: req.query.correo === 'actualizado',
        correoGuardado: req.query.correo === 'guardado',
        claveActualizada: req.query.clave === 'actualizada',
        registroSolicitado: req.query.registro === 'solicitado'
    });
};

exports.login = async (req, res) => {
    let seleccion = [];
    try {
        seleccion = await catalogo.seleccion(req.body.repuesto);
        const { id, version, pendiente } = await Auth.autenticar(req.body);
        if (pendiente) throw Object.assign(new Error('Tu cuenta aún necesita que el taller confirme su vinculación. Contactá al taller.'),{status:403});
        const usuario = await User.buscarPorId(id);

        if (!usuario || !destinos[usuario.rol] || usuario.version_credenciales !== version)
            throw Object.assign(new Error('Acceso no autorizado.'), { status: 403 });

        await iniciarSesion(req, id, version);
        res.redirect(seleccion.length && usuario.rol === 'cliente' ? destinoCliente(seleccion) : destinos[usuario.rol]);
    } catch (error) {
        const status = error.status || 500;

        if (status >= 500) console.error(error);

        res.set('Cache-Control','no-store').status(status).render('pages/login', {
            vista: 'login',
            seleccion,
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
function registro(req,res,error=null) {
    if (req.usuario && destinos[req.usuario.rol]) return res.redirect(destinos[req.usuario.rol]);
    return res.render('pages/registro',{error});
}
exports.registro = (req,res) => registro(req,res);
exports.solicitar = async (req,res,next) => {
    if (req.usuario) return res.redirect(destinos[req.usuario.rol] || '/login');
    try {
        await cuentas.solicitar(req.body);
        return res.redirect(303,'/login?registro=solicitado');
    } catch (error) {
        if (!error.status || error.status>=500) return next(error);
        return registro(req,res.status(error.status),error.message);
    }
};
