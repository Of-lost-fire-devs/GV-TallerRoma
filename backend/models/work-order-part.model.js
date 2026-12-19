const db = require('../config/database');

const estadosCerrados = ['listo', 'entregado', 'cancelado'];

function error(mensaje, status = 400) {
    throw Object.assign(new Error(mensaje), { status });
}

async function transaccion(operacion) {
    const conexion = await db.connect();

    try {
        await conexion.query('BEGIN');

        const resultado = await operacion(conexion);

        await conexion.query('COMMIT');

        return resultado;

    } catch (error) {
        await conexion.query('ROLLBACK');
        throw error;

    } finally {
        conexion.release();
    }
}

// CONSULTAS Y VALIDACIONES INTERNAS

async function bloquearOrden(conexion, id, { devolucion = false } = {}) {
    const { rows: [orden] } = await conexion.query(`
        SELECT id, estado, progreso
        FROM ordenes_trabajo
        WHERE id = $1
        FOR UPDATE
    `, [id]);

    if (!orden)
        error('La orden no existe.', 404);

    if (estadosCerrados.includes(orden.estado) && !(devolucion && orden.estado === 'cancelado'))
        error('La orden no permite modificar repuestos.', 409);

    return orden;
}

async function bloquearProducto(conexion, id) {
    const { rows: [producto] } = await conexion.query(`
        SELECT id, codigo, nombre, precio, stock, activo
        FROM productos
        WHERE id = $1
        FOR UPDATE
    `, [id]);

    if (!producto)
        error('El repuesto no existe.', 404);

    return producto;
}

async function actualizarStock(conexion, datos) {
    const {
        productoId, usuarioId, ordenId, tipo,
        cantidad, stockAnterior, stockNuevo, motivo
    } = datos;

    await conexion.query(`
        UPDATE productos
        SET stock = $2
        WHERE id = $1
    `, [productoId, stockNuevo]);

    await conexion.query(`
        INSERT INTO movimientos_stock (
            producto_id, usuario_id, orden_id,
            tipo, cantidad, stock_anterior,
            stock_nuevo, motivo
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
        productoId, usuarioId, ordenId, tipo,
        cantidad, stockAnterior, stockNuevo, motivo
    ]);
}

async function registrarHistorial(conexion, orden, usuarioId, observaciones) {
    await conexion.query(`
        INSERT INTO historial_ordenes (
            orden_id, usuario_id, estado_anterior,
            estado_nuevo, progreso, observaciones
        )
        VALUES ($1, $2, $3, $3, $4, $5)
    `, [
        orden.id, usuarioId, orden.estado,
        orden.progreso, observaciones
    ]);

    await conexion.query(`
        UPDATE ordenes_trabajo
        SET actualizado_en = NOW()
        WHERE id = $1
    `, [orden.id]);
}

// CONSULTAS GENERALES

exports.listar = async ordenId => {
    const { rows } = await db.query(`
        SELECT
            r.*,
            p.codigo,
            p.nombre,
            p.unidad,
            p.ubicacion,
            m.nombre AS marca,
            u.nombre AS usuario,
            r.cantidad * r.precio_unitario AS subtotal
        FROM orden_repuestos r
        JOIN productos p ON p.id = r.producto_id
        JOIN marcas m ON m.id = p.marca_id
        JOIN usuarios u ON u.id = r.usuario_id
        WHERE r.orden_id = $1
        ORDER BY r.creado_en DESC, r.id DESC
    `, [ordenId]);

    return rows;
};

exports.listarDisponibles = async () => {
    const { rows } = await db.query(`
        SELECT
            p.id, p.codigo, p.nombre, p.precio,
            p.stock, p.stock_minimo, p.unidad,
            p.ubicacion, p.aplicacion,
            m.nombre AS marca,
            c.nombre AS categoria
        FROM productos p
        JOIN marcas m ON m.id = p.marca_id
        JOIN categorias c ON c.id = p.categoria_id
        WHERE p.activo = TRUE AND p.stock > 0
        ORDER BY p.nombre, p.codigo
    `);

    return rows;
};

// RESUMEN ECONÓMICO

exports.resumen = async ordenId => {
    const { rows } = await db.query(`
        SELECT
            o.mano_obra,
            o.costo_estimado,
            COALESCE(SUM(r.cantidad * r.precio_unitario), 0)
                AS total_repuestos,
            o.mano_obra + COALESCE(SUM(r.cantidad * r.precio_unitario), 0)
                AS total_calculado
        FROM ordenes_trabajo o
        LEFT JOIN orden_repuestos r ON r.orden_id = o.id
        WHERE o.id = $1
        GROUP BY o.id
    `, [ordenId]);

    return rows[0] || null;
};

// INCORPORACIÓN DE REPUESTOS

exports.agregar = (
    ordenId, productoId, cantidad, usuarioId
) => transaccion(async conexion => {

    if (!Number.isInteger(cantidad) || cantidad < 1)
        error('La cantidad debe ser un entero positivo.');

    const orden = await bloquearOrden(conexion, ordenId);
    const producto = await bloquearProducto(conexion, productoId);

    if (!producto.activo)
        error('El repuesto está desactivado.', 409);

    if (producto.stock < cantidad)
        error('Stock insuficiente.', 409);

    const stockAnterior = producto.stock;
    const stockNuevo = stockAnterior - cantidad;

    const { rows: [repuesto] } = await conexion.query(`
        INSERT INTO orden_repuestos (
            orden_id, producto_id, usuario_id,
            cantidad, precio_unitario
        )
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
    `, [
        ordenId, productoId, usuarioId,
        cantidad, producto.precio
    ]);

    await actualizarStock(conexion, {
        productoId,
        usuarioId,
        ordenId,
        tipo: 'salida',
        cantidad,
        stockAnterior,
        stockNuevo,
        motivo: 'Repuesto utilizado en orden de trabajo.'
    });

    await registrarHistorial(
        conexion,
        orden,
        usuarioId,
        `Repuesto agregado: ${producto.nombre} (${producto.codigo}) x${cantidad}.`
    );

    return {
        repuesto,
        stock_anterior: stockAnterior,
        stock_nuevo: stockNuevo
    };
});

// DEVOLUCIÓN DE REPUESTOS

exports.devolver = (
    ordenId, repuestoId, usuarioId, motivo
) => transaccion(async conexion => {

    if (typeof motivo !== 'string' ||
        !motivo.trim() || motivo.trim().length > 250)
        error('Ingresá un motivo de devolución válido.');

    motivo = motivo.trim();

    const orden = await bloquearOrden(conexion, ordenId, { devolucion: true });

    const { rows: [repuesto] } = await conexion.query(`
        SELECT id, producto_id, cantidad, precio_unitario
        FROM orden_repuestos
        WHERE id = $1 AND orden_id = $2
        FOR UPDATE
    `, [repuestoId, ordenId]);

    if (!repuesto)
        error('El repuesto no está registrado en esta orden.', 404);

    const producto = await bloquearProducto(
        conexion, repuesto.producto_id
    );

    const cantidad = repuesto.cantidad;
    const stockAnterior = producto.stock;
    const stockNuevo = stockAnterior + cantidad;

    if (stockNuevo > 2147483647)
        error('Se superó el límite de existencias.', 409);

    await actualizarStock(conexion, {
        productoId: producto.id,
        usuarioId,
        ordenId,
        tipo: 'devolucion',
        cantidad,
        stockAnterior,
        stockNuevo,
        motivo
    });

    await conexion.query(`
        DELETE FROM orden_repuestos
        WHERE id = $1 AND orden_id = $2
    `, [repuestoId, ordenId]);

    await registrarHistorial(
        conexion,
        orden,
        usuarioId,
        `Repuesto devuelto: ${producto.nombre} (${producto.codigo}) x${cantidad}. ` +
        `Registro #${repuestoId}. Precio unitario: ${repuesto.precio_unitario}. ` +
        `Motivo: ${motivo}`
    );

    return {
        repuesto_id: repuestoId,
        producto_id: producto.id,
        cantidad,
        stock_anterior: stockAnterior,
        stock_nuevo: stockNuevo
    };
});