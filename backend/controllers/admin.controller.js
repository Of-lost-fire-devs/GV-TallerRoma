const db = require('../config/database');

// =====================================
// MENÚ GENERAL DEL ADMINISTRADOR
// =====================================

const menuAdmin = [
    { id: 'dashboard', nombre: 'Dashboard', icono: '▦', url: '/admin' },
    { id: 'presupuestos', nombre: 'Presupuestos', icono: '📋', url: '/admin/presupuestos' },
    { id: 'productos', nombre: 'Productos', icono: '📦', url: '/admin/productos' },
    { id: 'categorias', nombre: 'Categorías', icono: '▤' },
    { id: 'marcas-modelos', nombre: 'Marcas y modelos', icono: '🏷️' },
    { id: 'clientes', nombre: 'Clientes', icono: '👥' },
    { id: 'reparaciones', nombre: 'Reparaciones', icono: '🔧' },
    { id: 'mantenimientos', nombre: 'Mantenimientos', icono: '⚙️' },
    { id: 'ventas', nombre: 'Ventas', icono: '💰' },
    { id: 'garantias', nombre: 'Garantías', icono: '🛡️' },
    { id: 'notificaciones', nombre: 'Notificaciones', icono: '🔔' },
    { id: 'configuracion', nombre: 'Configuración', icono: '⚙️' }
];

// =====================================
// CONFIGURACIÓN GENERAL DEL PANEL
// =====================================

function crearPanel(titulo, activo, notificaciones = 0) {
    return {
        inicio: '/admin',
        etiqueta: 'ADMIN',
        grupo: 'ADMINISTRACIÓN',
        titulo,
        activo,
        notificaciones: Number(notificaciones),
        menu: menuAdmin
    };
}

// =====================================
// NOTIFICACIONES PENDIENTES
// =====================================

async function obtenerNotificaciones(usuarioId) {
    const { rows } = await db.query(`
        SELECT COUNT(*) AS total
        FROM notificaciones
        WHERE usuario_id = $1 AND leida = FALSE
    `, [usuarioId]);

    return Number(rows[0].total);
}

// =====================================
// DASHBOARD
// =====================================

exports.dashboard = async (req, res) => {

    const [{ rows: [datos] }, { rows: solicitudes }] =
        await Promise.all([

            db.query(`
                SELECT
                    (SELECT COUNT(*) FROM productos
                        WHERE activo = TRUE) AS productos,

                    (SELECT COUNT(*) FROM usuarios
                        WHERE rol = 'cliente'
                        AND activo = TRUE) AS clientes,

                    (SELECT COUNT(*) FROM presupuestos p
                        JOIN estados_presupuesto e
                            ON e.id = p.estado_id
                        WHERE e.codigo = 'pendiente') AS pendientes,

                    (SELECT COUNT(DISTINCT presupuesto_id)
                        FROM respuestas) AS respondidos,

                    (SELECT COUNT(*) FROM notificaciones
                        WHERE usuario_id = $1
                        AND leida = FALSE) AS notificaciones
            `, [req.usuario.id]),

            db.query(`
                SELECT
                    p.id,
                    COALESCE(u.usuario, p.nombre_invitado) AS cliente,

                    CASE WHEN p.usuario_id IS NULL
                        THEN 'Invitado'
                        ELSE 'Registrado'
                    END AS tipo,

                    e.nombre AS estado,
                    e.codigo AS estado_codigo,
                    p.creado_en

                FROM presupuestos p

                LEFT JOIN usuarios u
                    ON u.id = p.usuario_id

                JOIN estados_presupuesto e
                    ON e.id = p.estado_id

                ORDER BY p.creado_en DESC, p.id DESC
                LIMIT 10
            `)
        ]);

    const panel = crearPanel(
        'Panel administrativo',
        'dashboard',
        datos.notificaciones
    );

    const tarjetas = [
        {
            titulo: 'Productos activos',
            valor: datos.productos,
            icono: '📦',
            color: 'celeste',
            descripcion: 'Productos disponibles en el catálogo'
        },
        {
            titulo: 'Clientes registrados',
            valor: datos.clientes,
            icono: '👥',
            color: 'violeta',
            descripcion: 'Cuentas de clientes activas'
        },
        {
            titulo: 'Presupuestos pendientes',
            valor: datos.pendientes,
            icono: '⏳',
            color: 'amarillo',
            descripcion: 'Solicitudes pendientes de revisión'
        },
        {
            titulo: 'Presupuestos respondidos',
            valor: datos.respondidos,
            icono: '✓',
            color: 'verde',
            descripcion: 'Solicitudes con respuesta registrada'
        }
    ];

    res.render('admin/dashboard', {
        panel,
        tarjetas,
        solicitudes
    });
};

// =====================================
// GESTIÓN DE PRODUCTOS
// =====================================

exports.productos = async (req, res) => {

    const notificaciones = await obtenerNotificaciones(
        req.usuario.id
    );

    const panel = crearPanel(
        'Gestión de productos',
        'productos',
        notificaciones
    );

    res.render('admin/productos', { panel });
};

// =====================================
// GESTIÓN DE PRESUPUESTOS
// =====================================

exports.presupuestos = async (req, res) => {

    const notificaciones = await obtenerNotificaciones(
        req.usuario.id
    );

    const panel = crearPanel(
        'Gestión de presupuestos',
        'presupuestos',
        notificaciones
    );

    res.render('admin/presupuestos', { panel });
};