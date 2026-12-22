const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const { requerirSesion, requerirCliente, validarCSRF } = require('../middlewares/auth.middleware');
const Cuenta = require('../models/portal-account.model');
const Portal = require('../models/portal.model');
const Catalogo = require('../models/catalogo-publico.model');
const Presupuestos = require('../services/budget.service');
const V = require('../utils/validation');

const estados = {
    pendiente:'Pendiente', diagnostico:'En diagnóstico', en_proceso:'En reparación',
    esperando_repuestos:'Esperando repuestos', listo:'Listo', entregado:'Entregado',
    cancelado:'Cancelado', en_revision:'En revisión', respondido:'Respondido', finalizado:'Finalizado'
};
const fecha = new Intl.DateTimeFormat('es-AR',{dateStyle:'medium',timeZone:'America/Argentina/Buenos_Aires'});
const pesos = new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
const render = (req,res,vista,datos={},error=null) => res.render('portal/index',{
    vista,datos,error,guardado:req.query.guardado==='1',estados,
    fecha: valor => {
        if (!valor) return 'A confirmar';
        return typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)
            ? valor.split('-').reverse().join('/') : fecha.format(new Date(valor));
    },
    pesos: valor => pesos.format(valor)
});
const limite = n => rateLimit({windowMs:15*60_000,limit:n,standardHeaders:'draft-8',legacyHeaders:false,
    message:'Demasiadas solicitudes. Volvé a intentarlo más tarde.'});
router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();},requerirSesion,requerirCliente);
router.use((req,res,next)=>req.usuario.clave_temporal && req.path!=='/clave' ? res.redirect('/cliente/clave') : next());

function cambio(ruta, autorizacion, accion, destino) {
    router.post(ruta,validarCSRF,autorizacion,async(req,res,next)=>{
        try { await accion(req); return res.redirect(303,destino(req)); }
        catch (error) {
            if (!error.status) return next(error);
            return render(req,res.status(error.status),'error',{},error.message);
        }
    });
}

router.get('/',async(req,res)=>{
    const pagina=V.entero(req.query.pagina ?? 1,'Página',1,100000)-1;
    render(req,res,'inicio',{...await Portal.resumen(req.usuario,pagina),pagina});
});
router.get('/ordenes/:id',async (req,res)=>render(req,res,'orden',await Portal.orden(req.params.id,req.usuario)));
async function vistaSolicitud(req,res,estado=200,datos={},error=null) {
    const [productos,ordenes] = await Promise.all([Portal.catalogo(),Portal.ordenesParaPresupuesto(req.usuario)]);
    return render(req,res.status(estado),'solicitud',{productos,ordenes,...datos},error);
}
router.get('/presupuestos/nuevo',async (req,res)=>{
    const seleccion = await Catalogo.seleccion(req.query.repuesto, req.query);
    return vistaSolicitud(req,res,200,{
        ordenId:req.query.orden, ...(seleccion.length ? {codigos:seleccion.map(p=>p.codigo),cantidades:seleccion.map(p=>p.cantidad)} : {})
    });
});
router.get('/presupuestos/:id',async (req,res)=>render(req,res,'presupuesto',await Portal.presupuesto(req.params.id,req.usuario)));
router.get('/clave',(req,res)=>render(req,res,'clave'));
router.post('/clave',validarCSRF,limite(10),async(req,res,next)=>{
    try { await Cuenta.cambiar(req.usuario,req.body); }
    catch (error) {
        if (!error.status) return next(error);
        return render(req,res.status(error.status),'clave',{},error.message);
    }
    req.session.destroy(error=>{
        if (error) return next(error);
        res.clearCookie('tallerroma.sid');
        res.redirect(303,'/login?clave=actualizada');
    });
});
cambio('/ordenes/:id/notas',limite(40),req=>Portal.nota(req.params.id,req.usuario,req.body),
    req=>'/cliente/ordenes/'+req.params.id+'?guardado=1');
router.post('/presupuestos/nuevo',validarCSRF,limite(20),async(req,res,next)=>{
    try {
        const resultado = await Presupuestos.crearPortal(req.body,req.usuario);
        return res.redirect(303,'/cliente/presupuestos/'+resultado.id+'?guardado=1');
    } catch (error) {
        if (!error.status) return next(error);
        const valores = clave => [req.body[clave] ?? []].flat().slice(0,10);
        return vistaSolicitud(req,res,error.status,{
            ordenId:req.body.orden_id,codigos:valores('codigo'),cantidades:valores('cantidad'),
            mensaje:typeof req.body.mensaje==='string' ? req.body.mensaje.slice(0,2000) : ''
        },error.message);
    }
});
router.use((error,req,res,next)=> error.status && error.status < 500
    ? render(req,res.status(error.status),'error',{},error.message) : next(error));

module.exports = router;
