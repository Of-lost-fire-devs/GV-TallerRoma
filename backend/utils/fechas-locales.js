const V = require('./validation');
const zona = 'America/Argentina/Buenos_Aires';

function fecha(valor, campo) {
    if (valor === undefined || valor === '') return null;
    if (typeof valor !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(valor) || valor < '1900-01-01')
        V.error(`${campo}: fecha inválida.`);
    const dia = new Date(valor + 'T00:00:00Z');
    if (Number.isNaN(dia.valueOf()) || dia.toISOString().slice(0,10) !== valor)
        V.error(`${campo}: fecha inválida.`);
    return valor;
}
function rango(query = {}) {
    const desde = fecha(query.desde,'Desde'), hasta = fecha(query.hasta,'Hasta');
    if (desde && hasta && desde > hasta) V.error('La fecha Desde debe ser anterior o igual a Hasta.');
    return [desde,hasta];
}
module.exports = { zona, rango };
