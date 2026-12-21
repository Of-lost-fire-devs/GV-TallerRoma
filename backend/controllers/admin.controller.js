const db = require('../config/database');

const menuAdmin = [
    { id: 'dashboard', nombre: 'Panel principal', icono: '▦', url: '/admin' },
    { id: 'ordenes', nombre: 'Órdenes de trabajo', icono: '🔧', url: '/admin/ordenes'},
    { id: 'clientes', nombre: 'Clientes y vehículos', icono: '👥', url: '/admin/clientes'},
    { id: 'vehiculos', nombre: 'Vehículos y maquinaria', icono: '🚜', url: '/admin/vehiculos' },
    { id: 'productos', nombre: 'Repuestos e inventario', icono: '📦', url: '/admin/productos' },
    { id: 'presupuestos', nombre: 'Presupuestos', icono: '📋', url: '/admin/presupuestos' },
    { id: 'pagos', nombre: 'Cobros y pagos', icono: '💰', url: '/admin/pagos' },
    { id: 'asistencias', nombre: 'Asistencia vial', icono: '🚚', url: '/admin/asistencias' },
    { id: 'planes', nombre: 'Club Auxilio', icono: '🛡', url: '/admin/planes' },
    { id: 'suscripciones', nombre: 'Suscripciones', icono: '📅', url: '/admin/suscripciones' },
    { id: 'configuracion', nombre: 'Configuración', icono: '⚙', url: '/admin/configuracion' }
];

function crearPanel(titulo, activo, notificaciones = 0) {
    return {
        inicio: '/admin',
        etiqueta: 'ADMIN',
        grupo: 'GESTIÓN DEL TALLER',
        titulo,
        activo,
        notificaciones: Number(notificaciones),
        menu: menuAdmin
    };
}

async function obtenerNotificaciones(usuarioId) {
    const { rows: [datos] } = await db.query(`
        SELECT COUNT(*) AS total
        FROM notificaciones
        WHERE usuario_id = $1 AND leida = FALSE
    `, [usuarioId]);

    return Number(datos.total);
}

const Dashboard = require('../services/dashboard.service');
const Retiros = require('../services/operations/retiros');

async function mostrarDashboard(req, res, error = null) {
    const [datos, notificaciones] = await Promise.all([
        Dashboard.resumen(), obtenerNotificaciones(req.usuario.id)
    ]);
    res.render('admin/dashboard', {
        panel: crearPanel('Panel principal', 'dashboard', notificaciones),
        ...datos, error, retiroGuardado: req.query.retiro === '1', retiroAnulado: req.query.retiro === 'anulado'
    });
}
exports.dashboard = (req,res) => mostrarDashboard(req,res);
exports.retirarCaja = async (req,res) => {
    try {
        await Retiros.registrar(req.body,req.usuario);
        res.redirect(303,'/admin?retiro=1#caja');
    } catch (error) {
        if (!error.status) throw error;
        res.status(error.status);
        return mostrarDashboard(req,res,error.message);
    }
};

exports.anularRetiro = async (req,res) => {
    try {
        await Retiros.anular(req.params.id,req.body.motivo,req.usuario);
        res.redirect(303,'/admin?retiro=anulado#caja');
    } catch (error) {
        if (!error.status) throw error;
        res.status(error.status);
        return mostrarDashboard(req,res,error.message);
    }
};

exports.productos = async (req, res) => {
    const notificaciones = await obtenerNotificaciones(req.usuario.id);

    const panel = crearPanel(
        'Repuestos e inventario', 'productos', notificaciones
    );

    res.render('admin/productos', { panel });
};

const Vidriera = require('../models/vidriera.model');
const rutaVidriera = '/admin/productos/vidriera';
const filtrosVidriera = datos => ({
    q: typeof datos.q === 'string' ? datos.q.trim().slice(0,80) : '',
    filtro: typeof datos.filtro === 'string' && Object.hasOwn(Vidriera.opciones,datos.filtro) ? datos.filtro : '',
    pagina: typeof datos.pagina === 'string' && /^[1-9][0-9]{0,4}$/.test(datos.pagina) ? Number(datos.pagina) : 1
});
const urlVidriera = parametros => rutaVidriera + '?' + new URLSearchParams(parametros);

async function mostrarVidriera(req,res,datos,error = null) {
    const filtros = filtrosVidriera(datos);
    const [listado, notificaciones] = await Promise.all([
        Vidriera.listar(filtros.q, filtros.filtro, filtros.pagina), obtenerNotificaciones(req.usuario.id)
    ]);
    return res.render('admin/vidriera',{
        panel:crearPanel('Vidriera pública','productos',notificaciones), ...filtros, ...listado,
        opciones:Vidriera.opciones,maxDestacados:Vidriera.maxDestacados,
        guardado:req.query.guardado === '1',error,rutaVidriera,urlVidriera
    });
}

exports.vidriera = (req,res) => mostrarVidriera(req,res,req.query);
exports.guardarVidriera = async (req,res) => {
    try {
        if (req.params.id) await Vidriera.guardar(req.params.id,req.body.visibilidad);
        else await Vidriera.guardarLote(req.body.cambios);
        return res.redirect(303, urlVidriera({...filtrosVidriera(req.body),guardado:1}));
    } catch (error) {
        if (!error.status) throw error;
        return mostrarVidriera(req,res.status(error.status),req.body,error.message);
    }
};

exports.presupuestos = async (req, res) => {
    const notificaciones = await obtenerNotificaciones(req.usuario.id);

    const panel = crearPanel(
        'Gestión de presupuestos', 'presupuestos', notificaciones
    );

    res.render('admin/presupuestos', { panel });
};

exports.clientes = async (req, res, next) => {
    try {
        const notificaciones = await obtenerNotificaciones(
            req.usuario.id
        );

        const panel = crearPanel(
            'Clientes y vehículos',
            'clientes',
            notificaciones
        );

        res.render('admin/clientes', { panel });
    } catch (error) {
        next(error);
    }
};

exports.ordenes = async (req, res, next) => {
    try {
        const notificaciones = await obtenerNotificaciones(
            req.usuario.id
        );

        const panel = crearPanel(
            'Órdenes de trabajo',
            'ordenes',
            notificaciones
        );

        res.render('admin/ordenes', { panel });

    } catch (error) {
        next(error);
    }
};
exports.panel = async (titulo, activo, usuarioId) => crearPanel(titulo, activo, await obtenerNotificaciones(usuarioId));
