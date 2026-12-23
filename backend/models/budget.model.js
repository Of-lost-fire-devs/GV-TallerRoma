const db = require('../config/database');

// CONFIGURACIÓN Y UTILIDADES

const transiciones = {
    pendiente: ['cancelado'],
    en_revision: ['cancelado'],
    respondido: ['listo', 'cancelado'],
    listo: ['finalizado', 'cancelado'],
    finalizado: [],
    cancelado: []
};

const error = (mensaje, status = 409) => {
    throw Object.assign(new Error(mensaje), { status });
};

async function transaccion(operacion) {
    const conexion = await db.connect();

    try {
        await conexion.query('BEGIN');
        const resultado = await operacion(conexion);
        await conexion.query('COMMIT');
        return resultado;
    } catch (err) {
        await conexion.query('ROLLBACK');
        throw err;
    } finally {
        conexion.release();
    }
}

async function obtenerEstado(conexion, codigo) {
    const { rows: [estado] } = await conexion.query(`
        SELECT id FROM estados_presupuesto WHERE codigo = $1
    `, [codigo]);

    if (!estado) error(`Estado ${codigo} no configurado.`, 500);
    return estado.id;
}

async function bloquearPresupuesto(conexion, id) {
    const { rows: [presupuesto] } = await conexion.query(`
        SELECT p.id, p.usuario_id, p.cliente_id, e.codigo AS estado_codigo
        FROM presupuestos p
        JOIN estados_presupuesto e ON e.id = p.estado_id
        WHERE p.id = $1
        FOR UPDATE OF p
    `, [id]);

    if (!presupuesto) error('Presupuesto no encontrado.', 404);
    return presupuesto;
}

const alcance = (parametro = '$1') => `EXISTS (
    SELECT 1 FROM ordenes_trabajo o WHERE o.id = p.orden_id AND o.tecnico_id = ${parametro}
)`;

async function validarRevisor(conexion, id, usuario) {
    if (usuario?.rol === 'admin') return validarAdministrador(conexion, usuario.id);
    if (usuario?.rol !== 'tecnico') error('Revisor no autorizado.', 403);
    const { rowCount } = await conexion.query(`
        SELECT p.id FROM presupuestos p
        JOIN ordenes_trabajo o ON o.id = p.orden_id
        JOIN usuarios u ON u.id = o.tecnico_id
        WHERE p.id = $1 AND o.tecnico_id = $2 AND u.activo AND u.rol = 'tecnico'
        FOR SHARE OF o,u
    `, [id, usuario.id]);
    if (!rowCount) error('Presupuesto no encontrado.', 404);
}

exports.marcarVisto = (id, usuario) => transaccion(async conexion => {
    const p = await bloquearPresupuesto(conexion, id);
    await validarRevisor(conexion, id, usuario);
    if (!['pendiente', 'en_revision'].includes(p.estado_codigo)) return false;
    const { rowCount } = await conexion.query(`
        UPDATE presupuestos SET visto_en = NOW(), visto_por = $2
        WHERE id = $1 AND visto_en IS NULL
    `, [id, usuario.id]);
    return rowCount > 0;
});

async function validarAdministrador(conexion, adminId) {
    const { rows: [admin] } = await conexion.query(`
        SELECT id FROM usuarios
        WHERE id = $1 AND rol = 'admin' AND activo = TRUE
        FOR SHARE
    `, [adminId]);

    if (!admin) error('Administrador no autorizado.', 403);
}

async function bloquearDetalles(conexion, presupuestoId) {
    const { rows } = await conexion.query(`
        SELECT d.producto_id, d.cantidad, d.cantidad_confirmada,
               d.precio_confirmado, p.precio AS precio_actual, p.nombre, p.stock, p.activo
        FROM presupuesto_detalles d
        JOIN productos p ON p.id = d.producto_id
        WHERE d.presupuesto_id = $1
        ORDER BY p.id
        FOR UPDATE OF d
        FOR SHARE OF p
    `, [presupuestoId]);

    if (!rows.length) error('El presupuesto no contiene productos.');
    return rows;
}

async function registrarHistorial(conexion, presupuestoId, estadoId, usuarioId) {
    await conexion.query(`
        INSERT INTO historial_estados (presupuesto_id, estado_id, usuario_id)
        VALUES ($1, $2, $3)
    `, [presupuestoId, estadoId, usuarioId]);
}

async function actualizarEstado(conexion, presupuestoId, codigo, adminId) {
    const estadoId = await obtenerEstado(conexion, codigo);

    await conexion.query(`
        UPDATE presupuestos SET estado_id = $2 WHERE id = $1
    `, [presupuestoId, estadoId]);

    await registrarHistorial(conexion, presupuestoId, estadoId, adminId);
}

async function existeRespuesta(conexion, presupuestoId) {
    const { rows } = await conexion.query(`
        SELECT id FROM respuestas
        WHERE presupuesto_id = $1 LIMIT 1
    `, [presupuestoId]);

    return rows.length > 0;
}

function validarDisponibilidad(detalles) {
    for (const d of detalles) {
        if (d.cantidad_confirmada === null || d.precio_confirmado === null) {
            error('Debés completar la revisión de todos los productos.');
        }

        if (d.cantidad_confirmada > 0 &&
            (!d.activo || d.cantidad_confirmada > d.stock)) {
            error(`La disponibilidad de ${d.nombre} cambió. ` +
                'No se puede continuar con las cantidades confirmadas.');
        }
    }
}

// CONSULTAS DE PRESUPUESTOS

const consultaBase = `
    SELECT p.*, e.codigo AS estado_codigo, e.nombre AS estado, u.usuario, r.decision,
           COALESCE(c.nombre, u.nombre, p.nombre_invitado) AS cliente,
           COALESCE(c.email, u.email, p.email_invitado) AS email,
           COALESCE(c.telefono, u.telefono, p.telefono_invitado) AS telefono,
           CASE WHEN p.cliente_id IS NOT NULL THEN 'taller' WHEN p.usuario_id IS NULL THEN 'invitado'
                ELSE 'registrado' END AS tipo_cliente
    FROM presupuestos p
    JOIN estados_presupuesto e ON e.id = p.estado_id
    LEFT JOIN usuarios u ON u.id = p.usuario_id
    LEFT JOIN clientes c ON c.id = p.cliente_id
    LEFT JOIN respuestas r ON r.presupuesto_id = p.id
`;

const orden = 'ORDER BY p.creado_en DESC, p.id DESC';

exports.listar = async tecnico => {
    const { rows } = await db.query(`${consultaBase} ${tecnico ? 'WHERE ' + alcance() : ''} ${orden}`, tecnico ? [tecnico] : []);
    return rows;
};

exports.buscarPorId = async (id, tecnico) => {
    const { rows } = await db.query(`${consultaBase} WHERE p.id = $1 ${tecnico ? 'AND ' + alcance('$2') : ''}`, tecnico ? [id, tecnico] : [id]);
    return rows[0];
};

exports.listarPorUsuario = async usuarioId => {
    const { rows } = await db.query(`
        ${consultaBase} WHERE p.usuario_id = $1 ${orden}
    `, [usuarioId]);

    return rows;
};

exports.listarDetalles = async presupuestoId => {
    const { rows } = await db.query(`
        SELECT d.*, p.codigo, p.nombre, p.imagen,
               p.stock AS stock_actual, p.precio AS precio_actual,
               p.activo, m.nombre AS marca,
               d.cantidad * d.precio_unitario AS subtotal
        FROM presupuesto_detalles d
        JOIN productos p ON p.id = d.producto_id
        JOIN marcas m ON m.id = p.marca_id
        WHERE d.presupuesto_id = $1
        ORDER BY p.nombre
    `, [presupuestoId]);

    return rows;
};

exports.listarEstados = async () => {
    const { rows } = await db.query(`
        SELECT id, codigo, nombre FROM estados_presupuesto ORDER BY id
    `);

    return rows;
};

exports.listarHistorial = async presupuestoId => {
    const { rows } = await db.query(`
        SELECT h.id, h.creado_en, e.codigo, e.nombre AS estado,
               u.nombre AS responsable
        FROM historial_estados h
        JOIN estados_presupuesto e ON e.id = h.estado_id
        LEFT JOIN usuarios u ON u.id = h.usuario_id
        WHERE h.presupuesto_id = $1
        ORDER BY h.creado_en, h.id
    `, [presupuestoId]);

    return rows;
};

exports.estadisticas = async tecnico => {
    const { rows: [resumen] } = await db.query(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE e.codigo = 'pendiente' AND p.visto_en IS NULL) AS pendientes,
               COUNT(*) FILTER (WHERE e.codigo = 'en_revision' OR (e.codigo = 'pendiente' AND p.visto_en IS NOT NULL)) AS en_revision,
               COUNT(*) FILTER (WHERE e.codigo = 'respondido') AS respondidos,
               COUNT(*) FILTER (WHERE e.codigo = 'listo') AS listos,
               COUNT(*) FILTER (WHERE e.codigo = 'finalizado') AS finalizados,
               COUNT(*) FILTER (WHERE e.codigo = 'cancelado') AS cancelados
        FROM presupuestos p
        JOIN estados_presupuesto e ON e.id = p.estado_id
        ${tecnico ? 'WHERE ' + alcance() : ''}
    `, tecnico ? [tecnico] : []);

    return resumen;
};

// CREAR SOLICITUD

exports.crear = ({ usuarioId, cliente, clienteId = null, ordenId = null, adminId = null, desdePortal = false, mensaje, productos }) =>
    transaccion(async conexion => {
        if (adminId) {
            await validarAdministrador(conexion, adminId);
            const { rows: [activo] } = await conexion.query('SELECT id FROM clientes WHERE id=$1 AND activo FOR SHARE',[clienteId]);
            if (!activo) error('Cliente inexistente o inactivo.');
            if (ordenId) {
                const { rows: [orden] } = await conexion.query(`SELECT o.id FROM ordenes_trabajo o
                    JOIN vehiculos_clientes v ON v.id=o.vehiculo_cliente_id
                    WHERE o.id=$1 AND v.cliente_id=$2 AND o.estado<>'cancelado' FOR SHARE OF o,v`, [ordenId,clienteId]);
                if (!orden) error('La orden no pertenece al cliente o está cancelada.');
            }
        }
        if (desdePortal) {
            const { rows: [cuenta] } = await conexion.query(`SELECT u.id FROM usuarios u
                JOIN clientes c ON c.id=u.cliente_id WHERE u.id=$1 AND c.id=$2 AND c.activo
                AND u.activo AND u.rol='cliente' AND NOT u.clave_temporal FOR SHARE OF u,c`,[usuarioId,clienteId]);
            if (!cuenta) error('Cuenta de cliente no autorizada.',403);
            if (ordenId) {
                const { rowCount } = await conexion.query(`SELECT o.id
                    FROM ordenes_trabajo o JOIN vehiculos_clientes v ON v.id=o.vehiculo_cliente_id
                    WHERE o.id=$1 AND v.cliente_id=$2 AND v.activo
                    AND o.estado NOT IN ('entregado','cancelado') FOR SHARE OF o,v`,[ordenId,clienteId]);
                if (!rowCount) error('Orden no encontrada o ya cerrada.',404);
            }
        }
        const estadoId = await obtenerEstado(conexion, 'pendiente');
        const codigos = productos.map(p => p.codigo);

        const { rows: inventario } = await conexion.query(`
            SELECT id, codigo, nombre, precio, stock, activo
            FROM productos
            WHERE codigo = ANY($1::varchar[])
            ORDER BY id
            FOR SHARE
        `, [codigos]);

        const disponibles = new Map(inventario.map(p => [p.codigo, p]));

        for (const item of productos) {
            const producto = disponibles.get(item.codigo);

            if (!producto || !producto.activo) {
                error(`El producto ${item.codigo} ya no está disponible.`);
            }

            if (!desdePortal && item.cantidad > producto.stock) {
                error(`Stock insuficiente para ${producto.nombre}. ` +
                    `Disponible: ${producto.stock}.`);
            }
        }

        const { rows: [presupuesto] } = await conexion.query(`
            INSERT INTO presupuestos (
                usuario_id, nombre_invitado, email_invitado,
                telefono_invitado, estado_id, observaciones, cliente_id, orden_id
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING id, creado_en
        `, [
            usuarioId,
            cliente?.nombre ?? null,
            cliente?.email ?? null,
            cliente?.telefono ?? null,
            estadoId, mensaje, clienteId, ordenId
        ]);

        for (const item of productos) {
            const producto = disponibles.get(item.codigo);

            await conexion.query(`
                INSERT INTO presupuesto_detalles (
                    presupuesto_id, producto_id, cantidad, precio_unitario
                )
                VALUES ($1, $2, $3, $4)
            `, [presupuesto.id, producto.id, item.cantidad, producto.precio]);
        }

        await registrarHistorial(conexion, presupuesto.id, estadoId, adminId ?? usuarioId);

        return {
            id: presupuesto.id,
            estado: 'pendiente',
            creado_en: presupuesto.creado_en
        };
    });

// REVISIÓN ADMINISTRATIVA

async function guardarCantidades(conexion, presupuestoId, detalles, productos, soloCantidades = false) {
    const revision = new Map(productos.map(p => [p.producto_id, p]));

    if (productos.length !== detalles.length || revision.size !== detalles.length) {
        error('Debés revisar todos los productos.', 400);
    }

    for (const d of detalles) {
        const producto = revision.get(d.producto_id);

        if (!producto) error('Faltan productos por revisar.', 400);

        const cantidad = producto.cantidad_confirmada;

        if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > d.cantidad) {
            error(`Cantidad inválida para ${d.nombre}.`, 400);
        }

        if (cantidad > 0 && (!d.activo || cantidad > d.stock)) {
            error(`Stock insuficiente o producto desactivado: ${d.nombre}.`);
        }

        const precio = soloCantidades ? d.precio_confirmado ?? d.precio_actual : producto.precio_confirmado;
        if (soloCantidades && Number(precio) !== Number(producto.precio_visto)) {
            error(`El precio de ${d.nombre} cambió. Volvé a abrir el presupuesto antes de aceptar.`);
        }

        await conexion.query(`
            UPDATE presupuesto_detalles
            SET cantidad_confirmada = $3, precio_confirmado = $4
            WHERE presupuesto_id = $1 AND producto_id = $2
        `, [presupuestoId, d.producto_id, cantidad, precio]);
        d.cantidad_confirmada = cantidad;
        d.precio_confirmado = precio;
    }

}

exports.revisar = (presupuestoId, usuario, productos) =>
    transaccion(async conexion => {
        const presupuesto = await bloquearPresupuesto(conexion, presupuestoId);

        if (!['pendiente', 'en_revision'].includes(presupuesto.estado_codigo)) {
            error('El presupuesto no admite modificaciones.');
        }

        await validarRevisor(conexion, presupuestoId, usuario);

        const detalles = await bloquearDetalles(conexion, presupuestoId);
        await guardarCantidades(conexion, presupuestoId, detalles, productos);

        if (presupuesto.estado_codigo === 'pendiente') {
            await actualizarEstado(conexion, presupuestoId, 'en_revision', usuario.id);
        }

        const { rows: [resumen] } = await conexion.query(`
            SELECT SUM(cantidad_confirmada) AS unidades_confirmadas,
                   SUM(cantidad_confirmada * precio_confirmado) AS total_confirmado
            FROM presupuesto_detalles
            WHERE presupuesto_id = $1
        `, [presupuestoId]);

        return { id: presupuestoId, estado: 'en_revision', ...resumen };
    });

// RESPUESTA ADMINISTRATIVA

exports.responder = (presupuestoId, usuario, mensaje, publicar = false, decision = 'aceptado', productos = null) =>
    transaccion(async conexion => {
        const presupuesto = await bloquearPresupuesto(conexion, presupuestoId);
        await validarRevisor(conexion, presupuestoId, usuario);
        const permite = decision === 'rechazado' || productos ? ['pendiente', 'en_revision'] : ['en_revision'];
        if (!permite.includes(presupuesto.estado_codigo)) {
            error('El presupuesto no admite esta respuesta.');
        }

        if (publicar && !presupuesto.cliente_id) error('El presupuesto no está vinculado a un cliente del taller.');
        if (await existeRespuesta(conexion, presupuestoId)) error('El presupuesto ya tiene una respuesta.');
        if (decision === 'aceptado') {
            const detalles = await bloquearDetalles(conexion, presupuestoId);
            if (productos) await guardarCantidades(conexion, presupuestoId, detalles, productos, true);
            validarDisponibilidad(detalles);
            if (!detalles.some(d => d.cantidad_confirmada > 0)) {
                error('Confirmá al menos una unidad antes de aceptar. Podés rechazar la solicitud sin confirmar cantidades.');
            }
        }

        const { rows: [respuesta] } = await conexion.query(`
            INSERT INTO respuestas (presupuesto_id, admin_id, mensaje, visible_cliente, decision)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, mensaje, creado_en, visible_cliente, decision
        `, [presupuestoId, usuario.id, mensaje, publicar, decision]);

        await actualizarEstado(conexion, presupuestoId, 'respondido', usuario.id);
        return {
            id: presupuestoId,
            estado: 'respondido',
            tipo_cliente: presupuesto.usuario_id ? 'registrado' : 'invitado',
            respuesta
        };
    });

exports.buscarRespuesta = async presupuestoId => {
    const { rows } = await db.query(`
        SELECT r.id, r.presupuesto_id, r.admin_id, r.mensaje,
               r.creado_en, r.visible_cliente, r.decision, u.nombre AS responsable
        FROM respuestas r
        JOIN usuarios u ON u.id = r.admin_id
        WHERE r.presupuesto_id = $1
        ORDER BY r.creado_en DESC, r.id DESC
        LIMIT 1
    `, [presupuestoId]);

    return rows[0] || null;
};

// GESTIÓN DE ESTADOS ADMINISTRATIVOS

exports.cambiarEstado = (presupuestoId, adminId, nuevoEstado) =>
    transaccion(async conexion => {
        if (!['listo', 'finalizado', 'cancelado'].includes(nuevoEstado)) {
            error('Estado administrativo no válido.', 400);
        }

        const presupuesto = await bloquearPresupuesto(conexion, presupuestoId);

        await validarAdministrador(conexion, adminId);

        const estadoAnterior = presupuesto.estado_codigo;
        const permitidos = transiciones[estadoAnterior] || [];

        if (!permitidos.includes(nuevoEstado)) {
            error('El presupuesto no admite ese cambio de estado.');
        }

        if (nuevoEstado === 'listo') {
            const { rows: [respuesta] } = await conexion.query(
                'SELECT decision FROM respuestas WHERE presupuesto_id = $1', [presupuestoId]
            );
            if (!respuesta) error('El presupuesto no tiene una respuesta registrada.');
            if (respuesta.decision === 'rechazado') error('Un presupuesto rechazado no se puede preparar.');

            const detalles = await bloquearDetalles(conexion, presupuestoId);

            validarDisponibilidad(detalles);

            if (!detalles.some(d => d.cantidad_confirmada > 0)) {
                error('No hay unidades confirmadas para preparar el pedido.');
            }
        }

        await actualizarEstado(conexion, presupuestoId, nuevoEstado, adminId);

        return {
            id: presupuestoId,
            estado_anterior: estadoAnterior,
            estado: nuevoEstado,
            tipo_cliente: presupuesto.usuario_id ? 'registrado' : 'invitado'
        };
    });

exports.publicar = (presupuestoId,adminId) => transaccion(async conexion => {
    const presupuesto = await bloquearPresupuesto(conexion,presupuestoId);
    await validarAdministrador(conexion,adminId);
    if (!presupuesto.cliente_id || !['respondido','listo','finalizado'].includes(presupuesto.estado_codigo))
        error('Solo se puede publicar una respuesta registrada de un cliente del taller.');
    const { rowCount } = await conexion.query('UPDATE respuestas SET visible_cliente=TRUE WHERE presupuesto_id=$1',[presupuestoId]);
    if (!rowCount) error('No hay una respuesta registrada.');
});
