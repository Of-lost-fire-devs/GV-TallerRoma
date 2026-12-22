const db = require('../../config/database');
const V = require('../../utils/validation');

const selectVehiculo = `SELECT vc.id, vc.cliente_id, CONCAT_WS(' · ', c.nombre, CONCAT_WS(' ', v.marca, v.modelo),
    COALESCE(vc.patente, vc.numero_serie)) AS etiqueta, vc.activo AND c.activo AS activo
    FROM vehiculos_clientes vc JOIN clientes c ON c.id=vc.cliente_id JOIN vehiculos v ON v.id=vc.vehiculo_id`;
const filas = async (sql, valores = [], conexion = db) => (await conexion.query(sql, valores)).rows;
const uno = async (...args) => (await filas(...args))[0];
const existe = (objeto, mensaje) => objeto || V.error(mensaje, 404);
const limite = ' LIMIT 200';
const seleccion = (valor, lista, campo) =>
    lista.includes(valor) ? valor : V.error(`${campo} no válido.`);
const opc = (valor, campo, max) => V.texto(valor, campo, max, false);
const idOpcional = (valor, campo) => valor === '' || valor == null ? null : V.id(valor, campo);
const fecha = (valor, campo) => {
    const d = typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)
        ? new Date(`${valor}T00:00:00Z`) : null;
    if (!d || !Number.isFinite(+d) || d.toISOString().slice(0, 10) !== valor || valor < '1900-01-01')
        V.error(`${campo} no válida.`);
    return valor;
};
async function transaccion(fn) {
    const c = await db.connect();
    try {
        await c.query('BEGIN');
        const resultado = await fn(c);
        await c.query('COMMIT');
        return resultado;
    } catch (error) {
        await c.query('ROLLBACK');
        throw error;
    } finally { c.release(); }
}
async function vehiculoActivo(c, id) {
    const v = existe(await uno(`${selectVehiculo} WHERE vc.id=$1 FOR UPDATE OF vc FOR SHARE OF c`,
        [id], c), 'Vehículo no encontrado.');
    if (!v.activo) V.error('El vehículo o cliente está inactivo.', 409);
    return v;
}

module.exports = { selectVehiculo, filas, uno, existe, limite, seleccion, opc, idOpcional, fecha, transaccion, vehiculoActivo };
