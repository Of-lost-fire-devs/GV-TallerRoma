const V = require('../../utils/validation');
const Retiros = require('./retiros');
const { filas, uno, existe, seleccion, fecha, idOpcional, transaccion } = require('./queries');

const metodos = ['efectivo','tarjeta','transferencia'];
const estados = ['listo','entregado'];
const maximo = 999999999999n;
const zona = 'America/Argentina/Buenos_Aires';
const moneda = new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
const formato = n => moneda.format(Number(n));
const fechaHora = new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:zona});
const centavos = n => BigInt(String(n).split('.')[0])*100n + BigInt((String(n).split('.')[1]||'').padEnd(2,'0'));
const decimal = n => n < 0n ? '-' + decimal(-n) : `${n/100n}.${String(n%100n).padStart(2,'0')}`;
function importe(valor) {
    if (!['number','string'].includes(typeof valor)) V.error('Ingresá un monto válido.');
    const texto=String(valor).trim().replace(/^\$\s*/,'');
    let normal;
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(texto)) normal=texto.replace(/\./g,'').replace(',','.');
    else normal=texto.replace(',','.');
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(normal)) V.error('Ingresá un monto válido, con hasta dos decimales.');
    const monto=centavos(normal);
    if (monto<=0n || monto>maximo) V.error('El monto tiene que ser mayor que cero.');
    return monto;
}

function items(d) {
    const ids=[d.producto_id??[]].flat(), cantidades=[d.cantidad??[]].flat();
    if (ids.length!==cantidades.length || !ids.length || ids.length>60)
        V.error('Agregá entre 1 y 60 productos a la venta.');
    const lista=new Map();
    for (const [i,id] of ids.entries()) {
        const producto=V.id(id,'Producto');
        if (lista.has(producto)) V.error('Cada producto solo puede aparecer una vez.');
        lista.set(producto,V.entero(cantidades[i],'Cantidad',1));
    }
    return new Map([...lista].sort((a,b)=>a[0]-b[0]));
}
const pagosFechas = `p.creado_en >= ($1::date::timestamp AT TIME ZONE '${zona}')
    AND p.creado_en < (($2::date+1)::timestamp AT TIME ZONE '${zona}')
    AND ($3::int IS NULL OR p.usuario_id=$3)`;
const ordenesCobro = `SELECT o.id,c.nombre AS cliente,o.costo_estimado,
    GREATEST(o.costo_estimado-COALESCE(SUM(p.monto),0),0) AS saldo
    FROM ordenes_trabajo o JOIN vehiculos_clientes vc ON vc.id=o.vehiculo_cliente_id
    JOIN clientes c ON c.id=vc.cliente_id LEFT JOIN pagos p ON p.orden_id=o.id AND p.anulado_en IS NULL
    WHERE o.estado=ANY($1::text[]) AND ($2::int IS NULL OR o.tecnico_id=$2)
    GROUP BY o.id,c.nombre HAVING o.costo_estimado>COALESCE(SUM(p.monto),0) ORDER BY o.id DESC`;

exports.pagos = async (query={}, usuario) => {
    const { hoy }=await uno(`SELECT TO_CHAR(NOW() AT TIME ZONE '${zona}','YYYY-MM-DD') AS hoy`);
    const desde=query.desde ? fecha(query.desde,'Desde') : hoy;
    const hasta=query.hasta ? fecha(query.hasta,'Hasta') : (query.desde ? desde : hoy);
    if (desde>hasta) V.error('La fecha inicial no puede ser posterior a la final.');
    const pagina=V.entero(query.pagina??1,'Página',1,100000);
    const tecnico=usuario?.rol==='tecnico' ? usuario.id : null;
    const valores=[desde,hasta,tecnico];
    const gastosPagina=tecnico===null ? V.entero(query.gastos_pagina??1,'Página de gastos',1,100000) : 1;
    const [ordenes,pagos,totales,gastos]=await Promise.all([
        filas(ordenesCobro,[estados,tecnico]),
        filas(`SELECT p.id,p.orden_id,p.monto,p.monto_entregado,p.metodo,p.tipo_tarjeta,p.creado_en,
                p.anulado_en,p.motivo_anulacion,p.suscripcion_id,p.referencia,u.nombre AS responsable,pp.lineas,
                CASE WHEN p.metodo='efectivo' THEN COALESCE(p.monto_entregado,p.monto)-p.monto END AS vuelto
            FROM pagos p JOIN usuarios u ON u.id=p.usuario_id LEFT JOIN LATERAL (
                SELECT json_agg(json_build_object('codigo',codigo,'nombre',nombre,'cantidad',cantidad,'precio',precio_unitario)
                    ORDER BY producto_id) AS lineas FROM pago_productos WHERE pago_id=p.id
            ) pp ON true WHERE ${pagosFechas} ORDER BY p.creado_en DESC,p.id DESC LIMIT 100 OFFSET $4`,
        [...valores,(pagina-1)*100]),
        uno(`SELECT COUNT(*)::int AS cantidad,
                COALESCE(SUM(p.monto) FILTER(WHERE p.anulado_en IS NULL),0) AS total,
                COALESCE(SUM(p.monto) FILTER(WHERE p.anulado_en IS NULL AND p.suscripcion_id IS NOT NULL),0) AS mensualidades,
                COALESCE(SUM(p.monto) FILTER(WHERE p.anulado_en IS NULL AND p.metodo='efectivo'),0) AS efectivo,
                COALESCE(SUM(p.monto) FILTER(WHERE p.anulado_en IS NULL AND p.metodo='tarjeta'),0) AS tarjeta,
                COALESCE(SUM(p.monto) FILTER(WHERE p.anulado_en IS NULL AND p.metodo='transferencia'),0) AS transferencia,
                COALESCE(SUM(p.monto) FILTER(WHERE p.anulado_en IS NULL AND p.metodo='otro'),0) AS otro
            FROM pagos p WHERE ${pagosFechas}`,valores),
        tecnico===null ? Retiros.historial(desde,hasta,gastosPagina,usuario) : null
    ]);
    const neto=gastos ? decimal(centavos(totales.total)-centavos(gastos.total)) : null;
    return { ordenes,pagos,totales,gastos,neto,pagina,desde,hasta,formato,fechaHora,tecnico:tecnico!==null };
};

exports.productosCobro = async valor => {
    const buscar=V.texto(valor,'Búsqueda',100,false);
    if (!buscar) return [];
    const texto=buscar.replace(/[\\%_]/g,'\\$&');
    return filas(`SELECT id,codigo,nombre,precio,stock FROM productos WHERE activo AND stock>0
        AND (codigo ILIKE $1 OR nombre ILIKE $1) ORDER BY (LOWER(codigo)=LOWER($2)) DESC,nombre,id LIMIT 30`,
    ['%'+texto+'%',buscar]);
};

const firmaOperacion = d => [d.orden_id,d.usuario_id,d.monto_entregado,d.metodo,d.tipo_tarjeta];
exports.registrarPago = (d, usuario) => transaccion(async c => {
    const id=idOpcional(d.orden_id,'Orden'), entregado=importe(d.monto);
    const metodo=seleccion(d.metodo,metodos,'Método de pago');
    const tarjeta=metodo==='tarjeta' ? seleccion(d.tipo_tarjeta,['debito','credito'],'Tipo de tarjeta') : null;
    const lista=id===null ? items(d) : null;
    const operacion=V.texto(d.operacion_id,'Operación',36);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(operacion))
        V.error('Operación no válida. Recargá la pantalla.');

    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::uuid::text,0))',[operacion]);
    const anterior=await uno(`SELECT id,orden_id,suscripcion_id,usuario_id,COALESCE(monto_entregado,monto) AS monto_entregado,
        metodo,tipo_tarjeta FROM pagos WHERE operacion_id=$1`,[operacion],c);
    if (anterior) {
        const coincide=anterior.suscripcion_id===null && JSON.stringify(firmaOperacion(anterior))===JSON.stringify([id,usuario.id,decimal(entregado),metodo,tarjeta]);
        const lineas=lista ? await filas('SELECT producto_id,cantidad FROM pago_productos WHERE pago_id=$1 ORDER BY producto_id',[anterior.id],c) : [];
        if (!coincide || (lista && JSON.stringify([...lista])!==JSON.stringify(lineas.map(l=>[l.producto_id,l.cantidad]))))
            V.error('La operación ya se usó. Recargá la pantalla.',409);
        return anterior;
    }

    let total, productos=[];
    if (id!==null) {
        const o=existe(await uno('SELECT estado,tecnico_id,costo_estimado FROM ordenes_trabajo WHERE id=$1 FOR UPDATE',[id],c),'Orden no encontrada.');
        if (usuario.rol==='tecnico' && usuario.id!==o.tecnico_id) V.error('Orden no encontrada.',404);
        if (!estados.includes(o.estado)) V.error('La orden aún no está lista para registrar un cobro.',409);
        const { pagado }=await uno('SELECT COALESCE(SUM(monto),0) AS pagado FROM pagos WHERE orden_id=$1 AND anulado_en IS NULL',[id],c);
        total=centavos(o.costo_estimado)-centavos(pagado);
        if (total<=0n) V.error('La orden no tiene saldo pendiente.',409);
    } else {
        productos=await filas('SELECT id,codigo,nombre,precio,stock,activo FROM productos WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[[...lista.keys()]],c);
        if (productos.length!==lista.size) V.error('Hay un producto que ya no está disponible.',409);
        total=productos.reduce((acum,p)=>{
            const cantidad=lista.get(p.id);
            if (!p.activo || p.stock<cantidad) V.error(`No hay stock suficiente para ${p.codigo}.`,409);
            return acum+centavos(p.precio)*BigInt(cantidad);
        },0n);
        if (total<=0n || total>maximo) V.error('El total de la venta no es válido.',409);
        if (entregado<total) V.error('El monto no alcanza para cubrir la venta.',409);
    }

    if (d.total_visto && importe(d.total_visto)!==total)
        V.error('Cambió el saldo, el precio o el stock. Repasá el total y reintentá.',409);
    if (entregado>total && metodo!=='efectivo') V.error('El monto supera el total a cobrar. Solo el efectivo permite vuelto.',409);
    const monto=entregado>total ? total : entregado;
    const pago=await uno(`INSERT INTO pagos(orden_id,usuario_id,monto,monto_entregado,metodo,tipo_tarjeta,operacion_id)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[id,usuario.id,decimal(monto),decimal(entregado),metodo,tarjeta,operacion],c);
    for (const p of productos) {
        const cantidad=lista.get(p.id);
        await c.query(`INSERT INTO pago_productos(pago_id,producto_id,codigo,nombre,cantidad,precio_unitario)
            VALUES($1,$2,$3,$4,$5,$6)`,[pago.id,p.id,p.codigo,p.nombre,cantidad,p.precio]);
        await mover(c,p,usuario.id,'salida',cantidad,-cantidad,`Venta de mostrador #${pago.id}`);
    }
    return pago;
});

async function mover(c,p,usuario,tipo,cantidad,diferencia,motivo) {
    const nuevo=p.stock+diferencia;
    if (nuevo<0 || nuevo>2147483647) V.error('El stock resultante queda fuera del rango permitido.',409);
    await c.query('UPDATE productos SET stock=$2 WHERE id=$1',[p.id,nuevo]);
    await c.query(`INSERT INTO movimientos_stock(producto_id,usuario_id,tipo,cantidad,stock_anterior,stock_nuevo,motivo)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,[p.id,usuario,tipo,cantidad,p.stock,nuevo,motivo]);
}
exports.anularPago = (d,id,usuario) => transaccion(async c => {
    id=V.id(id);
    const motivo=V.texto(d.motivo,'Motivo de anulación',250);
    const pago=existe(await uno('SELECT orden_id,suscripcion_id,periodo_desde::text AS periodo_desde FROM pagos WHERE id=$1',[id],c),'Cobro no encontrado.');
    if (pago.orden_id!==null) await c.query('SELECT id FROM ordenes_trabajo WHERE id=$1 FOR UPDATE',[pago.orden_id]);
    if (pago.suscripcion_id!==null) {
        await c.query('SELECT id FROM suscripciones WHERE id=$1 FOR UPDATE',[pago.suscripcion_id]);
        if (await uno(`SELECT id FROM pagos WHERE suscripcion_id=$1 AND periodo_desde>$2
            AND anulado_en IS NULL LIMIT 1`,[pago.suscripcion_id,pago.periodo_desde],c))
            V.error('Anulá primero la mensualidad posterior de esta ficha.',409);
    }
    const anulado=await uno(`UPDATE pagos SET anulado_en=NOW(),anulado_por=$2,motivo_anulacion=$3
        WHERE id=$1 AND anulado_en IS NULL RETURNING id`,[id,usuario,motivo],c);
    if (!anulado) V.error('Ese registro ya fue anulado.',409);
    if (pago.orden_id===null && pago.suscripcion_id===null) {
        const productos=await filas(`SELECT p.id,p.stock,l.cantidad FROM pago_productos l JOIN productos p ON p.id=l.producto_id
            WHERE l.pago_id=$1 ORDER BY p.id FOR UPDATE OF p`,[id],c);
        if (d.devolver_stock==='1') {
            for (const p of productos)
                await mover(c,p,usuario,'devolucion',p.cantidad,p.cantidad,`Reingreso por anulación de venta #${id}`);
        }
    }
    return anulado;
});
