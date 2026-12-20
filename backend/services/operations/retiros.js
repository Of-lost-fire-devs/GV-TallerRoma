const db = require('../../config/database');
const V = require('../../utils/validation');
const { zona } = require('../../utils/fechas-locales');

function validarAdmin(usuario) {
    if (usuario?.rol !== 'admin') V.error('Acceso no autorizado.',403);
}

exports.registrar = async (body, usuario) => {
    validarAdmin(usuario);
    const concepto = V.texto(body.concepto,'Concepto',150);
    const texto = String(body.monto ?? '').trim();
    const monto = V.precio(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(texto) ? texto.replaceAll('.','') : texto);
    if (Number(monto) <= 0) V.error('El retiro debe ser mayor a cero.');
    const operacion = V.texto(body.operacion,'Operación',36);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operacion))
        V.error('Actualizá la página y volvé a intentar.');
    const { rowCount } = await db.query(`INSERT INTO caja_retiros(usuario_id,monto,concepto,operacion_id)
        VALUES ($1,$2,$3,$4) ON CONFLICT (operacion_id) DO UPDATE SET operacion_id=EXCLUDED.operacion_id
        WHERE caja_retiros.usuario_id=EXCLUDED.usuario_id AND caja_retiros.monto=EXCLUDED.monto
            AND caja_retiros.concepto=EXCLUDED.concepto RETURNING id`,[usuario.id,monto,concepto,operacion]);
    if (!rowCount) V.error('La operación ya se usó. Volvé a registrar el retiro desde el panel.',409);
};

exports.anular = async (id, motivo, usuario) => {
    validarAdmin(usuario);
    id = V.id(id,'Gasto');
    motivo = V.texto(motivo,'Motivo de anulación',250);
    const { rowCount } = await db.query(`UPDATE caja_retiros
        SET anulado_en=NOW(),anulado_por=$2,motivo_anulacion=$3
        WHERE id=$1 AND anulado_en IS NULL`,[id,usuario.id,motivo]);
    if (!rowCount) V.error('El gasto no existe o ya fue anulado.',409);
};

const filtro = `r.creado_en >= ($1::date::timestamp AT TIME ZONE '${zona}')
    AND r.creado_en < (($2::date+1)::timestamp AT TIME ZONE '${zona}')`;

exports.historial = async (desde,hasta,pagina,usuario) => {
    validarAdmin(usuario);
    const [{rows},{rows:[resumen]}] = await Promise.all([
        db.query(`SELECT r.id,r.concepto,r.monto,r.creado_en,r.anulado_en,r.motivo_anulacion,
            u.nombre AS responsable,a.nombre AS anulado_por
            FROM caja_retiros r JOIN usuarios u ON u.id=r.usuario_id
            LEFT JOIN usuarios a ON a.id=r.anulado_por
            WHERE ${filtro} ORDER BY r.creado_en DESC,r.id DESC LIMIT 50 OFFSET $3`,[desde,hasta,(pagina-1)*50]),
        db.query(`SELECT COUNT(*)::int AS cantidad,COALESCE(SUM(r.monto) FILTER(WHERE r.anulado_en IS NULL),0) AS total
            FROM caja_retiros r WHERE ${filtro}`,[desde,hasta])
    ]);
    return { filas:rows, ...resumen, pagina };
};
