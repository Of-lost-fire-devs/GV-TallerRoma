module.exports = {
    ...require('./operations/vehiculos'),
    ...require('./operations/pagos'),
    ...require('./operations/suscripciones'),
    ...require('./operations/asistencias'),
    ...require('./operations/cuentas'),
    ...require('./operations/tecnico'),
    ...require('./operations/movimientos')
};
