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

const esVisibilidad = valor => typeof valor === 'string' && Object.hasOwn(opciones, valor);

async function guardarCambios(cambios) {
    const conexion = await db.connect();
    try {
        await conexion.query('BEGIN');
        // El cupo es global, incluso si dos administradores guardan a la vez.
        await conexion.query('SELECT pg_advisory_xact_lock(841763, 8)');
        const {rows} = await conexion.query(
            'SELECT id, activo, visibilidad FROM productos WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE',
            [cambios.map(c => c.id)]);
        if (rows.length !== cambios.length) V.error('Uno de los productos ya no existe.',404);
        const porId = new Map(rows.map(p => [p.id,p]));
        let diferencia = 0;
        for (const {id,desde,visibilidad} of cambios) {
            const producto = porId.get(id);
            if (desde && producto.visibilidad !== desde)
                V.error('Cambió la visibilidad de un producto. Descartá el borrador y revisá la selección actual.',409);
            if (visibilidad !== 'interna' && !producto.activo) V.error('Activá el producto antes de publicarlo.',409);
            if (producto.activo)
                diferencia += Number(visibilidad === 'destacado') - Number(producto.visibilidad === 'destacado');
        }
        if (diferencia > 0) {
            const {rows:[{n}]} = await conexion.query(
                "SELECT count(*)::int AS n FROM productos WHERE activo AND visibilidad='destacado'");
            if (n + diferencia > maxDestacados)
                V.error('El carrusel está lleno. Podés elegir hasta ocho destacados; el catálogo no tiene ese límite.',409);
        }
        await conexion.query(`UPDATE productos AS p SET visibilidad = seleccion.visibilidad
            FROM unnest($1::int[],$2::text[]) AS seleccion(id,visibilidad) WHERE p.id = seleccion.id`,
            [cambios.map(c => c.id),cambios.map(c => c.visibilidad)]);
        await conexion.query('COMMIT');
    } catch (error) {
        await conexion.query('ROLLBACK');
        throw error;
    } finally {
        conexion.release();
    }
}

exports.guardar = (id, visibilidad) => {
    if (!esVisibilidad(visibilidad)) V.error('Elegí una opción válida de visibilidad.');
    return guardarCambios([{id:V.id(id,'Producto'),visibilidad}]);
};

exports.guardarLote = datos => {
    let lote;
    try { if (typeof datos === 'string') lote = JSON.parse(datos); } catch {}
    if (!Array.isArray(lote) || !lote.length || lote.length > 500)
        V.error('Elegí entre 1 y 500 cambios para guardar de una vez.');
    const cambios = lote.map(c => {
        if (!c || !esVisibilidad(c.desde) || !esVisibilidad(c.visibilidad))
            V.error('Elegí una opción válida de visibilidad.');
        return {id:V.id(c.id,'Producto'),desde:c.desde,visibilidad:c.visibilidad};
    });
    if (new Set(cambios.map(c => c.id)).size !== cambios.length)
        V.error('La lista contiene productos repetidos.');
    return guardarCambios(cambios);
};
