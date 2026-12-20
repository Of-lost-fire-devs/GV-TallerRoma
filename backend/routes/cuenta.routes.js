const router = require('express').Router();
const { randomUUID } = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const { requerirSesion, validarCSRF } = require('../middlewares/auth.middleware');
const db = require('../config/database');
const cuenta = require('../services/cuenta.service');
const correo = require('../services/cuenta-correo.service');

const limite = n => rateLimit({windowMs:15*60_000,limit:n,standardHeaders:'draft-8',legacyHeaders:false,
    message:'Demasiados intentos. Volvé a intentar en 15 minutos.'});
const codigos=limite(35), envios=limite(8), correoCambios=limite(6), cambios=limite(12);
const destinos={admin:'/admin',tecnico:'/tecnico',cliente:'/cliente'};
const generico='Si los datos corresponden a una cuenta con correo verificado, vas a recibir un código. Revisá también Spam.';
const cerrar = (req,res,next,destino) => req.session.destroy(error=>{
    if (error) return next(error);
    res.clearCookie('tallerroma.sid');
    res.redirect(303,destino);
});
async function perfil(req,res,mensaje=null,error=null) {
    const {rows:[estado]}=await db.query('SELECT email_verificado_en FROM usuarios WHERE id=$1',[req.usuario.id]);
    return res.render('pages/cuenta',{mensaje,error,correoVerificado:!!estado?.email_verificado_en,pendiente:!!req.session.confirmacionCorreo,
        correoDisponible:correo.disponible(),retorno:destinos[req.usuario.rol]||'/'});
}
function recuperacion(req,res,mensaje=null,error=null) {
    return res.render('pages/recuperar',{mensaje,error,paso:req.session.recuperacion && req.query.nuevo!=='1'?'codigo':'solicitar',
        correoDisponible:correo.disponible()});
}
const procesar = (accion,vista) => async (req,res,next) => {
    try { await accion(req,res,next); }
    catch (error) {
        if (error.status >= 400 && error.status < 600)
            return vista(req,res.status(error.status),null,error.message);
        next(error);
    }
};
router.use('/mi-cuenta',requerirSesion,(req,res,next)=>req.usuario.clave_temporal && req.usuario.rol==='cliente'
    ? res.redirect('/cliente/clave') : next());
router.get('/mi-cuenta',(req,res)=>perfil(req,res));
router.post('/mi-cuenta/clave',validarCSRF,cambios,procesar(async (req,res,next)=>{
    await cuenta.cambiarClave(req.usuario,req.body);
    cerrar(req,res,next,'/login?clave=actualizada');
},perfil));
router.post('/mi-cuenta/correo',validarCSRF,correoCambios,procesar(async (req,res,next)=>{
    const solicitud=await cuenta.solicitarCorreo(req.usuario,req.body);
    if (!solicitud) return cerrar(req,res,next,'/login?correo=guardado');
    req.session.confirmacionCorreo=solicitud;
    return perfil(req,res,'Enviamos un código al correo indicado. Todavía no cambiamos el correo de la cuenta.');
},perfil));
router.post('/mi-cuenta/correo/confirmar',validarCSRF,codigos,procesar(async (req,res,next)=>{
    await cuenta.confirmarCorreo(req.usuario,req.session.confirmacionCorreo,req.body.codigo);
    cerrar(req,res,next,'/login?correo=actualizado');
},perfil));
router.use('/recuperar-clave',(req,res,next)=>req.usuario ? res.redirect('/mi-cuenta') : next());
router.get('/recuperar-clave',(req,res)=>recuperacion(req,res));
router.post('/recuperar-clave',validarCSRF,envios,(req,res)=>{
    if (!correo.disponible()) return recuperacion(req,res.status(503),null,'El envío de correo aún no está configurado. Contactá al taller.');
    const identificador=typeof req.body.identificador==='string' ? req.body.identificador.trim().toLowerCase().slice(0,255) : '';
    if (req.session.recuperacionUsuario!==identificador) {
        req.session.recuperacionUsuario=identificador;
        req.session.recuperacion=randomUUID();
    }
    recuperacion(req,res,generico);
    void cuenta.solicitarClave(identificador,req.session.recuperacion);
});
router.post('/recuperar-clave/confirmar',validarCSRF,codigos,procesar(async (req,res,next)=>{
    await cuenta.recuperar(req.session.recuperacion,req.body);
    cerrar(req,res,next,'/login?clave=actualizada');
},recuperacion));
module.exports=router;
