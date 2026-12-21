const router = require('express').Router();
const Cuenta = require('../models/portal-account.model');
const Portal = require('../models/portal.model');
const Presupuestos = require('../services/budget.service');
const admin = require('../controllers/admin.controller');
const V = require('../utils/validation');
const { validarCSRF } = require('../middlewares/auth.middleware');

const ruta = '/portal-clientes';
const destino = '/admin'+ruta;

async function vista(req,res,error=null) {
    const pagina=V.entero(req.query.pagina ?? 1,'Página',1,100000)-1;
    const [panel,cuentas,notas] = await Promise.all([
        admin.panel('Portal de clientes','configuracion',req.usuario.id),Cuenta.listar(),Portal.adminNotas(pagina)
    ]);
    res.set('Cache-Control','no-store');
    return res.render('admin/portal-clientes',{panel,...cuentas,notas,error,pagina,guardado:req.query.guardado==='1'});
}
function guardar(path,accion,redirigir=()=>destino+'?guardado=1') {
    router.post(path,validarCSRF,async(req,res,next)=>{
        try {
            const valor=await accion(req);
            return res.redirect(303,redirigir(valor));
        } catch (error) {
            if (!error.status && error.code!=='23505') return next(error);
            const duplicado = error.code==='23505';
            return vista(req,res.status(duplicado ? 409 : error.status),
                duplicado ? 'El cliente ya tiene una cuenta o esas credenciales están en uso.' : error.message);
        }
    });
}
router.get(ruta,(req,res)=>vista(req,res));
guardar(ruta,req=>Cuenta.crear(req.body));
guardar(ruta+'/solicitudes/:id/aprobar',req=>Cuenta.aprobar(req.params.id,req.body));
guardar(ruta+'/solicitudes/:id/descartar',req=>Cuenta.descartar(req.params.id,req.body));
guardar(ruta+'/cuentas/:id/estado',req=>Cuenta.estado(req.params.id,req.body));
guardar(ruta+'/cuentas/:id/clave',req=>Cuenta.restablecer(req.params.id,req.body));
guardar(ruta+'/notas/:id/leer',req=>Portal.leer(req.params.id));
guardar(ruta+'/presupuestos/:id/publicar',req=>{
    if (req.body.confirmar !== 'true') V.error('Confirmá que el cliente podrá ver el mensaje y los importes.');
    return Presupuestos.publicar(req.params.id,req.usuario);
},
    ()=>'/admin/presupuestos');
module.exports = router;
