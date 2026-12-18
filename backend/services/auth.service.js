const bcrypt = require('bcrypt');
const User = require('../models/user.model');

const error = mensaje => Object.assign(new Error(mensaje), { status: 400 });

const hashValido = password =>
    typeof password === 'string' &&
    password.length >= 8 &&
    Buffer.byteLength(password, 'utf8') <= 72;

exports.registrar = async datos => {
    const nombre = String(datos.nombre || '').trim();
    const usuario = String(datos.usuario || '').trim().toLowerCase();
    const email = String(datos.email || '').trim().toLowerCase();
    const telefono = String(datos.telefono || '').trim();
    const { password, confirmarPassword } = datos;

    if (!nombre || nombre.length > 100)
        throw error('Ingresá un nombre válido.');

    if (!/^[a-z0-9_.-]{3,50}$/.test(usuario))
        throw error('El usuario debe tener entre 3 y 50 caracteres válidos.');

    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw error('Ingresá un correo válido.');

    if (telefono.length > 30)
        throw error('Ingresá un teléfono válido.');

    if (!hashValido(password))
        throw error('La contraseña debe tener al menos 8 caracteres y hasta 72 bytes.');

    if (password !== confirmarPassword)
        throw error('Las contraseñas no coinciden.');

    try {
        return await User.crear({
            nombre, usuario, email, telefono,
            passwordHash: await bcrypt.hash(password, 12)
        });
    } catch (e) {
        if (e.code === '23505')
            throw error('El usuario o correo ya está registrado.');

        throw e;
    }
};

exports.autenticar = async datos => {
    const identificador = String(datos.identificador || '').trim();
    const { password } = datos;

    if (!identificador || identificador.length > 254 || !hashValido(password))
        throw error('Usuario o contraseña incorrectos.');

    const cuenta = await User.buscarCredenciales(identificador);

    if (!cuenta || !await bcrypt.compare(password, cuenta.password_hash))
        throw error('Usuario o contraseña incorrectos.');

    return cuenta.id;
};