const db = require('../config/database');

// Un producto activo no es necesariamente público. Solo se muestran códigos aprobados.
const codigos = new Set((process.env.ROMA_PUBLIC_PRODUCT_CODES || '')
    .split(',').map(valor => valor.trim()).filter(valor => valor && valor.length <= 50).slice(0, 150));
const imagenPublica = /^\/imgs\/productos\/[a-z0-9-]+\.webp$/i;

exports.listado = async () => {
    if (!codigos.size) return [];
    const { rows } = await db.query(`
        SELECT p.codigo, p.nombre, p.descripcion, p.imagen, c.nombre AS categoria, m.nombre AS marca,
            COALESCE((SELECT json_agg(json_build_object(
                'marca', v.marca, 'modelo', v.modelo, 'desde', co.desde, 'hasta', co.hasta
            ) ORDER BY v.marca, v.modelo, co.desde)
                FROM compatibilidades co JOIN vehiculos v ON v.id = co.vehiculo_id
                WHERE co.producto_id = p.id), '[]'::json) AS vehiculos
        FROM productos p JOIN categorias c ON c.id = p.categoria_id JOIN marcas m ON m.id = p.marca_id
        WHERE p.activo AND p.codigo = ANY($1::text[])
        ORDER BY p.nombre, p.codigo
    `, [[...codigos]]);
    return rows.map(p => ({ ...p, imagen: imagenPublica.test(p.imagen ?? '') ? p.imagen : '' }));
};

exports.seleccion = async valor => {
    const solicitados = [...new Set((Array.isArray(valor) ? valor : [valor]).slice(0, 150)
        .filter(codigo => typeof codigo === 'string' && codigos.has(codigo)))].slice(0, 10);
    if (!solicitados.length) return [];
    const { rows } = await db.query('SELECT codigo, nombre FROM productos WHERE activo AND codigo = ANY($1::text[])', [solicitados]);
    const activos = new Map(rows.map(p => [p.codigo, p]));
    return solicitados.filter(codigo => activos.has(codigo)).map(codigo => activos.get(codigo));
};
exports.parametros = productos => new URLSearchParams(productos.map(p => ['repuesto', p.codigo])).toString();
