const V = require('../../utils/validation');
const { filas, uno, existe, limite, seleccion, opc, transaccion } = require("./queries");

const metodos = ['efectivo','transferencia','tarjeta','otro'];

const ordenesCobro = `SELECT o.id, c.nombre AS cliente, o.estado, o.costo_estimado,
    COALESCE(SUM(p.monto),0) AS pagado, GREATEST(o.costo_estimado-COALESCE(SUM(p.monto),0),0) AS saldo
    FROM ordenes_trabajo o JOIN vehiculos_clientes vc ON vc.id=o.vehiculo_cliente_id
    JOIN clientes c ON c.id=vc.cliente_id LEFT JOIN pagos p ON p.orden_id=o.id AND p.anulado_en IS NULL
    WHERE o.estado IN ('listo','entregado') GROUP BY o.id,c.nombre ORDER BY o.id DESC`;
exports.pagos = async () => ({
    ordenes: await filas(ordenesCobro), metodos,
    pagos: await filas(`SELECT p.*, u.nombre AS responsable FROM pagos p JOIN usuarios u ON u.id=p.usuario_id
        ORDER BY p.id DESC${limite}`)
});
exports.registrarPago = (d, usuario) => transaccion(async c => {
    const id = V.id(d.orden_id, 'Orden'), monto = V.precio(d.monto);
    const metodo = seleccion(d.metodo,metodos,'Método de pago');
    const referencia = opc(d.referencia,'Referencia',150), nota = opc(d.observaciones,'Observaciones',2000);
    const operacion = V.texto(d.operacion_id,'Operación',36);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(operacion))
        V.error('Operación no válida. Recargá la pantalla.');
    const o = existe(await uno('SELECT estado FROM ordenes_trabajo WHERE id=$1 FOR UPDATE',[id],c),'Orden no encontrada.');
    if (!['listo','entregado'].includes(o.estado)) V.error('La orden aún no está lista para registrar un cobro.',409);
    const anterior = await uno('SELECT id,orden_id,usuario_id,monto,metodo,referencia,observaciones FROM pagos WHERE operacion_id=$1',[operacion],c);
    if (anterior) {
        if (anterior.orden_id !== id || anterior.usuario_id !== usuario || Number(anterior.monto) !== Number(monto) ||
            anterior.metodo !== metodo || anterior.referencia !== referencia || anterior.observaciones !== nota)
            V.error('La operación ya se usó. Recargá la pantalla.',409);
        return anterior;
    }
    const pago = await uno(`INSERT INTO pagos(orden_id,usuario_id,monto,metodo,referencia,observaciones,operacion_id)
        SELECT o.id,$2,$3::numeric,$4,$5,$6,$7::uuid FROM ordenes_trabajo o WHERE o.id=$1
        AND $3::numeric > 0
        AND $3::numeric <= o.costo_estimado-COALESCE((SELECT SUM(monto) FROM pagos WHERE orden_id=o.id AND anulado_en IS NULL),0)
        RETURNING id`,[id,usuario,monto,metodo,referencia,nota,operacion],c);
    if (!pago) V.error('Ingresá un monto mayor a cero que no supere el saldo pendiente.',409);
    return pago;
});

exports.anularPago = (d,id,usuario) => transaccion(async c => {
    id=V.id(id);
    const motivo=V.texto(d.motivo,'Motivo de anulación',250);
    const pago=existe(await uno('SELECT orden_id FROM pagos WHERE id=$1',[id],c),'Cobro no encontrado.');
    await c.query('SELECT id FROM ordenes_trabajo WHERE id=$1 FOR UPDATE',[pago.orden_id]);
    const anulado=await uno(`UPDATE pagos SET anulado_en=NOW(),anulado_por=$2,motivo_anulacion=$3
        WHERE id=$1 AND anulado_en IS NULL RETURNING id`,[id,usuario,motivo],c);
    if(!anulado) V.error('Ese registro ya fue anulado.',409);
    return anulado;
});
