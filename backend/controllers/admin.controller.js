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

const estadosOrden = {
    pendiente: 'Pendiente',
    diagnostico: 'Diagnóstico',
    en_proceso: 'En proceso',
    esperando_repuestos: 'Esperando repuestos',
    listo: 'Listo para entregar',
    entregado: 'Entregado',
    cancelado: 'Cancelado'
};

const formatoMoneda = new Intl.NumberFormat('es', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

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

exports.dashboard = async (req, res) => {
    const [{ rows: [datos] }, { rows: ordenes }, notificaciones] =
        await Promise.all([
            db.query(`
                SELECT
                    (SELECT COUNT(*) FROM ordenes_trabajo
                        WHERE creado_en >= CURRENT_DATE
                        AND creado_en < CURRENT_DATE + INTERVAL '1 day'
                        AND estado <> 'cancelado') AS trabajos_hoy,

                    (SELECT COUNT(*) FROM ordenes_trabajo
                        WHERE estado IN (
                            'pendiente', 'diagnostico', 'en_proceso',
                            'esperando_repuestos'
                        )) AS en_taller,

                    (SELECT COUNT(*) FROM asistencias
                        WHERE estado IN (
                            'pendiente', 'en_camino', 'en_servicio'
                        )) AS asistencias,

                    (SELECT COUNT(*) FROM ordenes_trabajo
                        WHERE estado = 'listo') AS listos,

                    (SELECT COALESCE(SUM(
                        GREATEST(o.costo_estimado - COALESCE(p.total, 0), 0)
                    ), 0)
                    FROM ordenes_trabajo o
                    LEFT JOIN (
                        SELECT orden_id, SUM(monto) AS total
                        FROM pagos
                        WHERE anulado_en IS NULL
                        GROUP BY orden_id
                    ) p ON p.orden_id = o.id
                    WHERE o.estado IN ('listo', 'entregado')) AS pendiente_cobro
            `),

            db.query(`
                SELECT
                    o.id,
                    c.nombre AS cliente,
                    CONCAT_WS(' ', v.marca, v.modelo) AS vehiculo,
                    o.estado,
                    o.progreso,
                    o.actualizado_en
                FROM ordenes_trabajo o
                JOIN vehiculos_clientes vc
                    ON vc.id = o.vehiculo_cliente_id
                JOIN clientes c ON c.id = vc.cliente_id
                JOIN vehiculos v ON v.id = vc.vehiculo_id
                ORDER BY o.actualizado_en DESC, o.id DESC
                LIMIT 10
            `),

            obtenerNotificaciones(req.usuario.id)
        ]);

    const panel = crearPanel('Panel principal', 'dashboard', notificaciones);

    const tarjetas = [
        {
            titulo: 'Trabajos de hoy',
            valor: datos.trabajos_hoy,
            icono: '📋',
            color: 'naranja',
            descripcion: 'Órdenes ingresadas hoy'
        },
        {
            titulo: 'En taller',
            valor: datos.en_taller,
            icono: '🔧',
            color: 'amarillo',
            descripcion: 'Trabajos pendientes o en proceso'
        },
        {
            titulo: 'Asistencia vial',
            valor: datos.asistencias,
            icono: '🚚',
            color: 'azul',
            descripcion: 'Servicios activos'
        },
        {
            titulo: 'Listos para entregar',
            valor: datos.listos,
            icono: '✓',
            color: 'verde',
            descripcion: 'Trabajos terminados'
        },
        {
            titulo: 'Saldo estimado pendiente de cobro',
            valor: `$ ${formatoMoneda.format(datos.pendiente_cobro)}`,
            icono: '💰',
            color: 'dinero',
            descripcion: 'Órdenes listas o entregadas, menos pagos registrados'
        }
    ];

    res.render('admin/dashboard', {
        panel,
        tarjetas,
        ordenes,
        estadosOrden
    });
};

exports.productos = async (req, res) => {
    const notificaciones = await obtenerNotificaciones(req.usuario.id);

    const panel = crearPanel(
        'Repuestos e inventario', 'productos', notificaciones
    );

    res.render('admin/productos', { panel });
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
