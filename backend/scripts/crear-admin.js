const bcrypt = require('bcrypt');
const readline = require('readline');
const db = require('../config/database');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const preguntar = texto =>
    new Promise(resolve => rl.question(texto, resolve));

function preguntarPassword(texto) {
    return new Promise((resolve, reject) => {
        if (!process.stdin.isTTY)
            return reject(new Error('Se requiere una terminal interactiva.'));

        const escribir = rl._writeToOutput;

        process.stdout.write(texto);
        rl._writeToOutput = () => {};

        rl.question('', valor => {
            rl._writeToOutput = escribir;
            process.stdout.write('\n');
            resolve(valor);
        });
    });
}

async function crearAdmin() {
    try {
        const { rows: [conexion] } = await db.query(`
            SELECT current_database() AS base, current_user AS usuario
        `);

        if (conexion.base !== 'taller_roma' ||
            conexion.usuario !== 'taller_roma_app')
            throw new Error('Base de datos no autorizada.');

        console.log('\n=== CREAR ADMINISTRADOR DE TALLER ROMA ===\n');

        const nombre = (await preguntar('Nombre completo: ')).trim();
        const usuario = (await preguntar('Usuario: ')).trim().toLowerCase();
        const email = (await preguntar('Correo: ')).trim().toLowerCase();
        const telefono = (await preguntar('Telefono (opcional): ')).trim();

        if (!nombre || nombre.length > 100)
            throw new Error('Nombre no valido.');

        if (!/^[a-z0-9_.-]{3,50}$/.test(usuario))
            throw new Error('Usuario no valido.');

        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new Error('Correo no valido.');

        if (telefono.length > 30)
            throw new Error('Telefono no valido.');

        const password = await preguntarPassword('Contrasena: ');
        const confirmar = await preguntarPassword('Confirmar contrasena: ');

        if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72)
            throw new Error('La contrasena debe tener al menos 12 caracteres y hasta 72 bytes.');

        if (password !== confirmar)
            throw new Error('Las contrasenas no coinciden.');

        const passwordHash = await bcrypt.hash(password, 12);

        const { rows: [admin] } = await db.query(`
            INSERT INTO usuarios
                (nombre, usuario, email, telefono, password_hash, rol)
            VALUES ($1, $2, $3, $4, $5, 'admin')
            RETURNING id, nombre, usuario, email, rol, activo
        `, [nombre, usuario, email, telefono || null, passwordHash]);

        console.log('\nAdministrador creado correctamente.\n');
        console.table([admin]);

    } catch (error) {
        console.error(error.code === '23505'
            ? 'El usuario o correo ya existe.'
            : error.message);

        process.exitCode = 1;
    } finally {
        rl.close();
        await db.end();
    }
}

crearAdmin();