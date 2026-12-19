const path = require('node:path');
const fs = require('node:fs/promises');

const frontend = path.resolve(__dirname, '../../frontend');
const configurado = process.env.STORAGE_DIR?.trim();
const base = configurado ? path.resolve(configurado) : null;
const productos = base ? path.join(base, 'productos') : path.join(frontend, 'imgs/productos');
const reparaciones = base ? path.join(base, 'reparaciones') : path.resolve(__dirname, '../../storage/reparaciones');

function dentro(de, destino) {
    const relativa = path.relative(de, destino);
    return !relativa || (!path.isAbsolute(relativa) && relativa !== '..' && !relativa.startsWith('..' + path.sep));
}

async function inicializar() {
    if (process.env.NODE_ENV === 'production' && !base)
        throw new Error('Configurá STORAGE_DIR en un volumen persistente para producción.');

    if (!base) return;

    if (!path.isAbsolute(configurado))
        throw new Error('STORAGE_DIR tiene que ser una ruta absoluta.');

    const frontendReal = await fs.realpath(frontend);
    if (dentro(frontend, base))
        throw new Error('STORAGE_DIR no puede estar dentro del frontend público.');

    await fs.mkdir(base, { recursive: true });
    const baseReal = await fs.realpath(base);
    if (dentro(frontendReal, baseReal))
        throw new Error('STORAGE_DIR no puede apuntar al frontend público.');

    for (const directorio of [productos, reparaciones]) {
        await fs.mkdir(directorio, { recursive: true });
        const destino = await fs.realpath(directorio);
        if (destino !== path.join(baseReal, path.basename(directorio)))
            throw new Error('Las carpetas de imágenes deben ser directorios separados dentro de STORAGE_DIR.');
        await fs.access(destino, fs.constants.W_OK);
    }
}

module.exports = { frontend, productos, reparaciones, inicializar };
