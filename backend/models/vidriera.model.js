const db = require('../config/database');
const V = require('../utils/validation');

const opciones = {
    interna: 'Solo inventario',
    catalogo: 'Mostrar en catálogo',
    destacado: 'Mostrar en catálogo y carrusel'
};
const maxDestacados = 8;
const porPagina = 20;
exports.opciones = opciones;
exports.maxDestacados = maxDestacados;

exports.listar = async (busqueda, filtro, pagina) => {
    const [datos, conteo] = await Promise.all([
        db.query(`SELECT id, nombre, codigo, activo, visibilidad FROM productos
            WHERE strpos(translate(lower(nombre || ' ' || codigo),'áéíóúü','aeiouu'),
                translate(lower($1),'áéíóúü','aeiouu')) > 0
                AND ($2 = '' OR visibilidad = $2)
            ORDER BY nombre, id LIMIT $3 OFFSET $4`,
        [busqueda, filtro, porPagina + 1, (pagina - 1) * porPagina]),
        db.query("SELECT count(*)::int AS total FROM productos WHERE activo AND visibilidad='destacado'")
    ]);
    const haySiguiente = datos.rows.length > porPagina;
    return {productos:datos.rows.slice(0,porPagina), haySiguiente, destacados:conteo.rows[0].total};
};

exports.guardar = async (id, visibilidad) => {
    if (typeof visibilidad !== 'string' || !Object.hasOwn(opciones, visibilidad))
        V.error('Elegí una opción válida de visibilidad.');
    const conexion = await db.connect();
    try {
        await conexion.query('BEGIN');
        // Serializa las publicaciones para respetar el cupo aun con dos administradores a la vez.
        await conexion.query('SELECT pg_advisory_xact_lock(841763, 8)');
        const {rows:[producto]} = await conexion.query(
            'SELECT activo, visibilidad FROM productos WHERE id = $1 FOR UPDATE', [V.id(id,'Producto')]);
        if (!producto) V.error('Producto no encontrado.',404);
        if (visibilidad !== 'interna' && !producto.activo) V.error('Activá el producto antes de publicarlo.',409);
        if (visibilidad === 'destacado' && producto.visibilidad !== 'destacado') {
            const {rows:[{n}]} = await conexion.query(
                "SELECT count(*)::int AS n FROM productos WHERE activo AND visibilidad='destacado'");
            if (n >= maxDestacados) V.error('El carrusel está lleno. Quitá un destacado antes de sumar otro.',409);
        }
        await conexion.query('UPDATE productos SET visibilidad = $2 WHERE id = $1', [id,visibilidad]);
        await conexion.query('COMMIT');
    } catch (error) {
        await conexion.query('ROLLBACK');
        throw error;
    } finally {
        conexion.release();
    }
};
