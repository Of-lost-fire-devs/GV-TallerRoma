const Auth = require('../services/auth.service');
const User = require('../models/user.model');
const cuentas = require('../models/portal-account.model');
const registroCorreo = require('../services/registro-correo.service');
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
    const seleccion = await catalogo.seleccion(req.query.repuesto, req.query);
    if (req.usuario && destinos[req.usuario.rol]) return res.redirect(
        seleccion.length && req.usuario.rol === 'cliente' ? destinoCliente(seleccion) : destinos[req.usuario.rol]);
    res.set('Cache-Control','no-store');

    res.render('pages/login', {
        vista: 'login',
        seleccion, consulta: catalogo.parametros(seleccion),
        error: null,
        correoActualizado: req.query.correo === 'actualizado',
        correoGuardado: req.query.correo === 'guardado',
        claveActualizada: req.query.clave === 'actualizada',
        registroVerificado: req.query.registro === 'verificado',
        registroSolicitado: req.query.registro === 'solicitado'
    });
};

exports.login = async (req, res) => {
    let seleccion = [];
    try {
        seleccion = await catalogo.seleccion(req.body.repuesto, req.body);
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
            seleccion, consulta: catalogo.parametros(seleccion),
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
async function registro(req,res,error=null,verificar=false) {
    if (req.usuario && destinos[req.usuario.rol]) return res.redirect(destinos[req.usuario.rol]);
    const campos=req.method==='POST' ? (req.body ?? {}) : req.query;
    const seleccion=await catalogo.seleccion(campos.repuesto, campos);
    return res.render('pages/registro',{error,verificar,automatico:registroCorreo.disponible(),seleccion});
}
exports.registro = (req,res) => registro(req,res);
exports.solicitar = async (req,res,next) => {
    if (req.usuario) return res.redirect(destinos[req.usuario.rol] || '/login');
    try {
        const seleccion=await catalogo.seleccion(req.body.repuesto, req.body);
        const consulta=catalogo.parametros(seleccion);
        if (!registroCorreo.disponible()) {
            await cuentas.solicitar(req.body);
            return res.redirect(303,'/login?registro=solicitado'+(consulta ? '&'+consulta : ''));
        }
        const id=await registroCorreo.emitir(req.body);
        if (id) req.session.registro={id,consulta};
        if (!req.session.registro) return registro(req,res.status(429),'Esperá un minuto antes de volver a intentar.');
        return res.redirect(303,'/registro/verificar');
    } catch (error) {
        if (!error.status || error.status>=500 && error.status!==503) return next(error);
        return registro(req,res.status(error.status),error.message);
    }
};
exports.verificar = (req,res) => registroCorreo.disponible() && req.session.registro
    ? registro(req,res,null,true)
    : res.redirect('/registro');
exports.confirmarRegistro = async (req,res,next) => {
    const borrador=req.session.registro;
    if (!registroCorreo.disponible() || !borrador || req.usuario) return res.redirect('/registro');
    try {
        await registroCorreo.confirmar(borrador.id,req.body.codigo);
        delete req.session.registro;
        const consulta=new URLSearchParams(borrador.consulta);
        const seleccion=await catalogo.seleccion(borrador.repuestos ?? consulta.getAll('repuesto'), Object.fromEntries(consulta));
        return res.redirect(303,'/login?registro=verificado&'+catalogo.parametros(seleccion));
    } catch (error) {
        if (!error.status || error.status>=500) return next(error);
        return registro(req,res.status(error.status),error.message,true);
    }
};
