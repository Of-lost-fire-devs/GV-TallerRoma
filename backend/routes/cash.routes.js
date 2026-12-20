const { Router } = require('express');
const { randomUUID } = require('node:crypto');
const { validarCSRF } = require('../middlewares/auth.middleware');
const O = require('../services/operations/pagos');
const Retiros = require('../services/operations/retiros');

module.exports = ({base, panel, admin=false}) => {
    const router=Router();
    async function ver(req,res,error) {
        let datos;
        try { datos=await O.pagos(req.query,req.usuario); }
        catch (err) {
            if (!err.status) throw err;
            res.status(err.status);
            error=err.message;
            datos=await O.pagos({},req.usuario);
        }
        res.set('Cache-Control','no-store');
        return res.render('admin/operaciones',{
            panel:await panel(req),modulo:'pagos',datos,base,error,
            guardado:req.query.guardado==='1',gastoAnulado:req.query.gasto==='anulado',operacion:randomUUID()
        });
    }
    router.get('/',(req,res)=>ver(req,res));
    router.get('/productos',async(req,res,next)=>{
        try { res.set('Cache-Control','no-store').json({ productos:await O.productosCobro(req.query.q) }); }
        catch (err) { if (!err.status) return next(err); res.status(err.status).json({ error:err.message }); }
    });
    function guardar(ruta,accion) {
        router.post(ruta,validarCSRF,async(req,res,next)=>{
            try { await accion(req); res.redirect(303,base+'?guardado=1'); }
            catch (err) {
                if (!err.status && err.code!=='23505') return next(err);
                const codigo=err.status || 409;
                return ver(req,res.status(codigo),err.status ? err.message : 'La operación ya fue registrada.');
            }
        });
    }
    guardar('/',req=>O.registrarPago(req.body,req.usuario));
    if (admin) {
        guardar('/:id/anular',req=>O.anularPago(req.body,req.params.id,req.usuario.id));
        router.post('/gastos/:id/anular',validarCSRF,async(req,res,next)=>{
            try {
                await Retiros.anular(req.params.id,req.body.motivo,req.usuario);
                const q=new URLSearchParams({gasto:'anulado'});
                for(const key of ['desde','hasta','pagina','gastos_pagina'])
                    if(typeof req.query[key]==='string') q.set(key,req.query[key]);
                res.redirect(303,base+'?'+q+'#gastos');
            } catch(error) {
                if(!error.status) return next(error);
                return ver(req,res.status(error.status),error.message);
            }
        });
    }
    return router;
};
