const { filas, limite, idOpcional } = require("./queries");

exports.inventario = async producto => ({
    productos: await filas('SELECT id,codigo,nombre FROM productos ORDER BY nombre'),
    producto,
    movimientos: await filas(`SELECT m.*, p.codigo,p.nombre,u.nombre AS responsable
        FROM movimientos_stock m JOIN productos p ON p.id=m.producto_id
        LEFT JOIN usuarios u ON u.id=m.usuario_id
        WHERE ($1::integer IS NULL OR m.producto_id=$1) ORDER BY m.id DESC${limite}`,
        [idOpcional(producto,'Producto')])
});
