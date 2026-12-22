const router = require('express').Router();
const { randomUUID } = require('node:crypto');
const db = require('../config/database');
const admin = require('../controllers/admin.controller');
const O = require('../services/operations.service');
const Budget = require('../services/budget.service');
const V = require('../utils/validation');
const { validarCSRF } = require('../middlewares/auth.middleware');

const modulos = {
    vehiculos: ['Vehículos y maquinaria', O.vehiculos],
    movimientos: ['Movimientos de inventario', req => O.inventario(req.query.producto)],
    planes: ['Club Auxilio', O.planes],
    suscripciones: ['Suscripciones de asistencia vial', O.suscripciones],
    asistencias: ['Asistencia vial', O.asistencias],
    configuracion: ['Configuración', O.configuracion],
    notificaciones: ['Notificaciones', req => O.notificaciones(req.usuario.id)],
    nuevo: ['Nuevo presupuesto interno', async req => {
        const [clientes,ordenes,productos] = await Promise.all([
            db.query('SELECT id,nombre FROM clientes WHERE activo ORDER BY nombre'),
            db.query(`SELECT o.id,v.cliente_id,c.nombre AS cliente FROM ordenes_trabajo o JOIN vehiculos_clientes v ON v.id=o.vehiculo_cliente_id
                JOIN clientes c ON c.id=v.cliente_id WHERE o.estado<>'cancelado' AND c.activo ORDER BY o.id DESC`),
            db.query('SELECT codigo,nombre,stock FROM productos WHERE activo AND stock>0 ORDER BY nombre')
        ]);
        const contexto = req.method==='POST' ? req.body : req.query;
        let origen = null;
        if (contexto.unidad) {
            const id = Number(contexto.unidad);
            if (Number.isSafeInteger(id) && id>0 && id<=2147483647) {
                const {rows:[v]}=await db.query('SELECT id,cliente_id FROM vehiculos_clientes WHERE id=$1 AND activo',[id]);
                if (v && clientes.rows.some(c=>c.id===v.cliente_id))
                    origen={unidad:v.id,cliente:v.cliente_id,orden:Number(contexto.orden ?? contexto.orden_id) || null};
            }
        }
        return { clientes:clientes.rows,ordenes:ordenes.rows,productos:productos.rows,origen };
    }]
};
const url = modulo => '/admin/'+(modulo==='nuevo' ? 'presupuestos/nuevo' : modulo);
async function render(req,res,modulo,error) {
    const [titulo,cargar] = modulos[modulo];
    const [panel,datos] = await Promise.all([
        admin.panel(titulo, modulo==='nuevo' ? 'presupuestos' : modulo, req.usuario.id), cargar(req)
    ]);
    res.set('Cache-Control','no-store');
    return res.render('admin/operaciones', { panel,modulo,datos,error,guardado:req.query.guardado==='1',operacion:randomUUID() });
}
function guardar(ruta,modulo,accion,destino=url(modulo)) {
    router.post(ruta,validarCSRF,async(req,res,next)=>{
        try {
            await accion(req);
            return res.redirect(303,destino+'?guardado=1');
        } catch (err) {
            if (!err.status && err.code!=='23505') return next(err);
            res.status(err.code==='23505' ? 409 : err.status);
            return render(req,res,modulo,err.code==='23505' ? 'Ya existe un registro con estos datos.' : err.message);
        }
    });
}
for (const modulo of Object.keys(modulos))
    router.get(url(modulo).slice('/admin'.length),(req,res)=>render(req,res,modulo));
guardar('/vehiculos','vehiculos',r=>O.crearModelo(r.body));
guardar('/vehiculos/:id','vehiculos',r=>O.editarModelo(r.body,r.params.id));
router.use('/pagos',require('./cash.routes')({
    base:'/admin/pagos',admin:true,panel:req=>admin.panel('Cobros y pagos','pagos',req.usuario.id)
}));
guardar('/planes','planes',r=>O.crearPlan(r.body));
guardar('/planes/:id','planes',r=>O.editarPlan(r.body,r.params.id));
guardar('/suscripciones','suscripciones',r=>O.crearSuscripcion(r.body));
guardar('/suscripciones/activar','suscripciones',r=>O.activarFicha(r.body));
guardar('/suscripciones/:id/pagos','suscripciones',r=>O.registrarMensualidad(r.body,r.params.id,r.usuario));
guardar('/suscripciones/:id/estado','suscripciones',r=>O.estadoSuscripcion(r.body,r.params.id));
guardar('/asistencias','asistencias',r=>O.crearAsistencia(r.body,r.usuario.id));
guardar('/asistencias/:id/asignar','asistencias',r=>O.asignarAsistencia(r.body,r.params.id));
guardar('/asistencias/:id/estado','asistencias',r=>O.estadoAsistencia(r.body,r.params.id));
guardar('/configuracion/tecnicos','configuracion',r=>O.crearTecnico(r.body));
guardar('/configuracion/tecnicos/:id','configuracion',r=>O.estadoTecnico(r.body,r.params.id));
guardar('/notificaciones/:id/leer','notificaciones',r=>O.leerNotificacion(r.body,r.params.id,r.usuario.id));
router.post('/presupuestos/nuevo',validarCSRF,async(req,res,next)=>{
    try {
        if (req.body.unidad) {
            const unidad=V.id(req.body.unidad,'Unidad');
            const cliente=V.id(req.body.cliente_id,'Cliente');
            const {rowCount}=await db.query(`SELECT 1 FROM vehiculos_clientes
                WHERE id=$1 AND cliente_id=$2 AND activo`,[unidad,cliente]);
            if (!rowCount) V.error('La unidad no corresponde al cliente.',409);
        }
        const p=await Budget.crearInterno(req.body,req.usuario);
        return res.redirect(303,req.body.unidad
            ? '/admin/ordenes?volver=estimacion&presupuesto='+p.id
            : '/admin/presupuestos?guardado=1');
    } catch(error) {
        if (!error.status) return next(error);
        return render(req,res.status(error.status),'nuevo',error.message);
    }
});
module.exports = router;
