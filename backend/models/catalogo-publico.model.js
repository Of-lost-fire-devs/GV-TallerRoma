const db = require('../config/database');

const imagenPublica = /^\/imgs\/productos\/[a-z0-9-]+\.webp$/i;

exports.listado = async (destacados = false) => {
    const { rows } = await db.query(`
        SELECT p.codigo, p.nombre, p.descripcion, p.imagen, c.nombre AS categoria, m.nombre AS marca,
            COALESCE((SELECT json_agg(json_build_object(
                'marca', v.marca, 'modelo', v.modelo, 'desde', co.desde, 'hasta', co.hasta
            ) ORDER BY v.marca, v.modelo, co.desde)
                FROM compatibilidades co JOIN vehiculos v ON v.id = co.vehiculo_id
                WHERE co.producto_id = p.id), '[]'::json) AS vehiculos
        FROM productos p JOIN categorias c ON c.id = p.categoria_id JOIN marcas m ON m.id = p.marca_id
        WHERE p.activo AND p.visibilidad IN ('catalogo', 'destacado')
            AND (NOT $1::boolean OR p.visibilidad = 'destacado')
        ORDER BY p.nombre, p.codigo
        LIMIT CASE WHEN $1 THEN 8 ELSE NULL END
    `, [destacados]);
    return rows.map(p => ({ ...p, imagen: imagenPublica.test(p.imagen ?? '') ? p.imagen : '' }));
};

exports.maximoSeleccion = 10;
exports.maximaCantidad = 999;
exports.cantidad = (campos, codigo) => {
    const valor = campos?.['cantidad_' + codigo];
    return typeof valor === 'string' && /^[1-9][0-9]{0,2}$/.test(valor) ? Number(valor) : 1;
};
const codigosSeleccion = valor => [...new Set((Array.isArray(valor) ? valor : [valor]).slice(0, 150)
    .filter(codigo => typeof codigo === 'string' && /^[A-Z0-9_-]{1,50}$/.test(codigo)))].slice(0, exports.maximoSeleccion);
exports.codigosSeleccion = codigosSeleccion;

exports.seleccion = async (valor, campos) => {
    const solicitados = codigosSeleccion(valor);
    if (!solicitados.length) return [];
    const { rows } = await db.query(
        "SELECT codigo, nombre FROM productos WHERE activo AND visibilidad IN ('catalogo', 'destacado') AND codigo = ANY($1::text[])",
        [solicitados]);
    const activos = new Map(rows.map(p => [p.codigo, p]));
    return solicitados.filter(codigo => activos.has(codigo)).map(codigo => ({ ...activos.get(codigo), cantidad: exports.cantidad(campos, codigo) }));
};
exports.parametros = productos => new URLSearchParams(productos.flatMap(p => [
    ['repuesto', p.codigo], ...(p.cantidad > 1 ? [['cantidad_' + p.codigo, p.cantidad]] : [])
])).toString();
