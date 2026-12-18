const error = (mensaje, status = 400) => {
    throw Object.assign(new Error(mensaje), { status });
};

const texto = (valor, campo, max, obligatorio = true) => {
    if (valor != null && typeof valor !== 'string')
        error(`${campo} no es válido.`);

    const resultado = (valor || '').trim();

    if (obligatorio && !resultado)
        error(`${campo} es obligatorio.`);

    if (resultado.length > max)
        error(`${campo} admite hasta ${max} caracteres.`);

    return resultado || null;
};

const entero = (valor, campo, min = 0, max = 2147483647) => {
    if (!['string', 'number'].includes(typeof valor) ||
        !/^-?\d+$/.test(String(valor).trim()))
        error(`${campo} debe ser un número entero.`);

    const numero = Number(valor);

    if (!Number.isSafeInteger(numero) || numero < min || numero > max)
        error(`${campo} debe estar entre ${min} y ${max}.`);

    return numero;
};

const id = (valor, campo = 'Identificador') =>
    entero(valor, campo, 1);

const precio = valor => {
    if (!['string', 'number'].includes(typeof valor))
        error('El precio no es válido.');

    const numero = String(valor).trim().replace(',', '.');

    if (!/^\d{1,10}(\.\d{1,2})?$/.test(numero))
        error('Ingresá un precio válido con hasta dos decimales.');

    return numero;
};

const booleano = valor => {
    if ([true, 'true', '1', 1].includes(valor)) return true;
    if ([false, 'false', '0', 0].includes(valor)) return false;

    error('El estado indicado no es válido.');
};

module.exports = {
    error, texto, entero, id, precio, booleano
};