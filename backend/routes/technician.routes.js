const router = require('express').Router();
const O = require('../services/operations.service');
const { requerirSesion,validarCSRF } = require('../middlewares/auth.middleware');

router.use(requerirSesion,(req,res,next)=>{
    if (req.usuario.rol!=='tecnico') return res.status(403).send('Acceso no autorizado.');
    res.set('Cache-Control','no-store');
    next();
});
async function render(req,res,error) {
    const datos=await O.panelTecnico(req.usuario.id);
    const panel={inicio:'/tecnico',titulo:'Mis trabajos',grupo:'TALLER ROMA',activo:'trabajos',
        notificacionesUrl:'/tecnico#avisos',notificaciones:datos.notificaciones.filter(n=>!n.leida).length,
        menu:[{id:'trabajos',nombre:'Mis trabajos',icono:'🔧',url:'/tecnico'}]};
    res.render('admin/operaciones',{panel,datos,modulo:'tecnico',error,guardado:req.query.guardado==='1'});
}
router.get('/',(req,res)=>render(req,res));
for (const [ruta,accion] of Object.entries({
    '/ordenes/:id':O.avanceTecnico, '/asistencias/:id':O.estadoAsistencia,
    '/notificaciones/:id/leer':O.leerNotificacion
})) router.post(ruta,validarCSRF,async(req,res,next)=>{
    try { await accion(req.body,req.params.id,req.usuario.id);res.redirect(303,'/tecnico?guardado=1'); }
    catch(error){ if(!error.status) return next(error);res.status(error.status);return render(req,res,error.message); }
});
module.exports=router;
