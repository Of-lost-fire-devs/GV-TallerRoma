const bcrypt = require('bcrypt');
const User = require('../models/user.model');

const error = mensaje => Object.assign(new Error(mensaje), { status: 400 });

const passwordValida = password =>
    typeof password === 'string' &&
    password.length >= 8 &&
    Buffer.byteLength(password, 'utf8') <= 72;

exports.autenticar = async datos => {
    const identificador = String(datos?.identificador || '').trim();
    const password = datos?.password;
    const mensaje = 'Usuario o contraseña incorrectos.';

    if (!identificador || identificador.length > 254 || !passwordValida(password))
        throw error(mensaje);

    const cuenta = await User.buscarCredenciales(identificador);

    if (!cuenta || !await bcrypt.compare(password, cuenta.password_hash))
        throw error(mensaje);

    return { id:cuenta.id, version:cuenta.version_credenciales, pendiente:cuenta.rol==='cliente' && !cuenta.cliente_id };
};