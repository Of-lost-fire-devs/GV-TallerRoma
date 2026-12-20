const router = require('express').Router();
const O = require('../services/operations.service');
const { requerirSesion,validarCSRF } = require('../middlewares/auth.middleware');

router.use(requerirSesion,(req,res,next)=>{
    if (req.usuario.rol!=='tecnico') return res.status(403).send('Acceso no autorizado.');
    res.set('Cache-Control','no-store');
    next();
});
const menu=[
    {id:'trabajos',nombre:'Mis trabajos',icono:'🔧',url:'/tecnico'},
    {id:'presupuestos',nombre:'Presupuestos asignados',icono:'📋',url:'/tecnico/presupuestos'},
    {id:'pagos',nombre:'Cobros y pagos',icono:'💳',url:'/tecnico/pagos'}
];
const panelTecnico=(titulo,activo,notificaciones)=>({inicio:'/tecnico',titulo,grupo:'TALLER ROMA',activo,
    notificacionesUrl:'/tecnico#avisos',notificaciones:notificaciones.filter(n=>!n.leida).length,menu});
async function render(req,res,error) {
    const datos=await O.panelTecnico(req.usuario.id);
    const panel=panelTecnico('Mis trabajos','trabajos',datos.notificaciones);
    res.render('admin/operaciones',{panel,datos,modulo:'tecnico',error,guardado:req.query.guardado==='1'});
}
router.use('/pagos',require('./cash.routes')({
    base:'/tecnico/pagos',panel:async req=>panelTecnico('Cobros y pagos','pagos',(await O.panelTecnico(req.usuario.id)).notificaciones)
}));
router.get('/',(req,res)=>render(req,res));
router.post('/ordenes/:id/recepcion',validarCSRF,async(req,res,next)=>{
    try {
        await require('../services/recepcion.service').registrar(req.params.id,req.usuario);
        res.redirect(303,'/tecnico?guardado=1');
    } catch (error) {
        if (!error.status) return next(error);
        res.status(error.status);
        return render(req,res,error.message);
    }
});
for (const [ruta,accion] of Object.entries({
    '/ordenes/:id':O.avanceTecnico, '/asistencias/:id':O.estadoAsistencia,
    '/notificaciones/:id/leer':O.leerNotificacion
})) router.post(ruta,validarCSRF,async(req,res,next)=>{
    try { await accion(req.body,req.params.id,req.usuario.id);res.redirect(303,'/tecnico?guardado=1'); }
    catch(error){ if(!error.status) return next(error);res.status(error.status);return render(req,res,error.message); }
});
module.exports=router;
