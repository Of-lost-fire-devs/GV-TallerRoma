const db = require('../config/database');

const consultaBase = `
    SELECT p.*,
        c.nombre AS categoria,
        m.nombre AS marca
    FROM productos p
    JOIN categorias c ON c.id = p.categoria_id
    JOIN marcas m ON m.id = p.marca_id
`;

exports.listar = async () => {
    const { rows } = await db.query(`
        ${consultaBase}
        ORDER BY p.id DESC
    `);
    return rows;
};

exports.listarActivos = async () => {
    const { rows } = await db.query(`
        ${consultaBase}
        WHERE p.activo = TRUE
        ORDER BY p.nombre
    `);
    return rows;
};

exports.buscarPorId = async id => {
    const { rows } = await db.query(`
        ${consultaBase}
        WHERE p.id = $1
    `, [id]);
    return rows[0];
};

exports.buscarPorCodigo = async codigo => {
    const { rows } = await db.query(`
        ${consultaBase}
        WHERE p.codigo = $1
    `, [codigo]);
    return rows[0];
};

exports.crear = async producto => {
    const {
        codigo, nombre, descripcion,
        categoria_id, marca_id,
        precio, stock, imagen
    } = producto;

    const { rows } = await db.query(`
        INSERT INTO productos (
            codigo, nombre, descripcion,
            categoria_id, marca_id,
            precio, stock, imagen
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        RETURNING *
    `, [
        codigo, nombre, descripcion,
        categoria_id, marca_id,
        precio, stock, imagen
    ]);

    return rows[0];
};

exports.actualizar = async (id, producto) => {
    const {
        codigo, nombre, descripcion,
        categoria_id, marca_id,
        precio, imagen
    } = producto;

    const { rows } = await db.query(`
        UPDATE productos SET
            codigo = $2,
            nombre = $3,
            descripcion = $4,
            categoria_id = $5,
            marca_id = $6,
            precio = $7,
            imagen = $8
        WHERE id = $1
        RETURNING *
    `, [
        id, codigo, nombre, descripcion,
        categoria_id, marca_id, precio, imagen
    ]);

    return rows[0];
};

exports.ajustarStock = async (id, cantidad) => {
    const { rows } = await db.query(`
        UPDATE productos
        SET stock = (stock::bigint + $2::bigint)::integer
        WHERE id = $1
        AND stock::bigint + $2::bigint
            BETWEEN 0 AND 2147483647
        RETURNING *
    `, [id, cantidad]);

    return rows[0];
};

exports.cambiarEstado = async (id, activo) => {
    const { rows } = await db.query(`
        UPDATE productos
        SET activo = $2
        WHERE id = $1
        RETURNING *
    `, [id, activo]);

    return rows[0];
};

exports.estadisticas = async () => {
    const { rows } = await db.query(`
        SELECT
            COUNT(*) AS total,
            COUNT(*) FILTER (
                WHERE activo = TRUE
            ) AS activos,
            COUNT(*) FILTER (
                WHERE activo = TRUE AND stock BETWEEN 1 AND 5
            ) AS stock_bajo,
            COUNT(*) FILTER (
                WHERE activo = TRUE AND stock = 0
            ) AS agotados
        FROM productos
    `);

    return rows[0];
};

exports.listarCompatibilidades = async id => {
    const { rows } = await db.query(`
        SELECT v.id AS vehiculo_id,
            v.marca, v.modelo, c.desde, c.hasta
        FROM compatibilidades c
        JOIN vehiculos v ON v.id = c.vehiculo_id
        WHERE c.producto_id = $1
        ORDER BY v.marca, v.modelo, c.desde
    `, [id]);

    return rows;
};

exports.agregarCompatibilidad = async (
    productoId, vehiculoId, desde, hasta
) => {
    const { rows } = await db.query(`
        INSERT INTO compatibilidades (
            producto_id, vehiculo_id, desde, hasta
        )
        VALUES ($1,$2,$3,$4)
        ON CONFLICT DO NOTHING
        RETURNING *
    `, [productoId, vehiculoId, desde, hasta]);

    return rows[0];
};

exports.quitarCompatibilidad = async (
    productoId, vehiculoId, desde, hasta
) => {
    const { rowCount } = await db.query(`
        DELETE FROM compatibilidades
        WHERE producto_id = $1
        AND vehiculo_id = $2
        AND desde = $3
        AND hasta = $4
    `, [productoId, vehiculoId, desde, hasta]);

    return rowCount > 0;
};

exports.eliminar = async id => {
    const { rowCount } = await db.query(`
        DELETE FROM productos
        WHERE id = $1
    `, [id]);

    return rowCount > 0;
};

exports.establecerStock = async (id, cantidad) => {
    const { rows } = await db.query(`
        UPDATE productos
        SET stock = $2
        WHERE id = $1
        RETURNING *
    `, [id, cantidad]);

    return rows[0];
};

exports.listarCatalogo = async () => {
    const { rows } = await db.query(`
        SELECT
            p.codigo,
            p.nombre,
            p.descripcion,
            p.precio,
            p.stock,
            p.imagen,
            c.nombre AS categoria,
            m.nombre AS marca,

            COALESCE(
                (
                    SELECT json_agg(
                        json_build_object(
                            'tipo', v.tipo,
                            'vehiculoMarca', v.marca,
                            'modelo', v.modelo,
                            'desde', co.desde,
                            'hasta', co.hasta
                        )
                        ORDER BY v.marca, v.modelo, co.desde
                    )
                    FROM compatibilidades co
                    JOIN vehiculos v
                        ON v.id = co.vehiculo_id
                    WHERE co.producto_id = p.id
                ),
                '[]'::json
            ) AS compatibilidades

        FROM productos p

        JOIN categorias c
            ON c.id = p.categoria_id

        JOIN marcas m
            ON m.id = p.marca_id

        WHERE p.activo = TRUE

        ORDER BY p.nombre, p.codigo
    `);

    return rows;
};