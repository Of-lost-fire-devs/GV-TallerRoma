const sharp = require('sharp');
const path = require('path');
const fs = require('fs/promises');
const { randomUUID } = require('crypto');
const V = require('../utils/validation');

const carpeta = path.resolve(
    __dirname, '../../frontend/imgs/productos'
);

exports.guardar = async archivo => {
    if (!archivo)
        V.error('Seleccioná una imagen.');

    let imagen;

    try {
        const procesador = sharp(archivo.buffer, {
            limitInputPixels: 25000000
        });

        const metadata = await procesador.metadata();

        if (!['jpeg', 'png', 'webp'].includes(metadata.format))
            V.error('Formato de imagen no permitido.');

        imagen = await procesador
            .rotate()
            .resize(1200, 1200, {
                fit: 'inside',
                withoutEnlargement: true
            })
            .webp({ quality: 85 })
            .toBuffer();

    } catch (error) {
        V.error('La imagen no es válida o no se pudo procesar.');
    }

    await fs.mkdir(carpeta, { recursive: true });

    const nombre = `${randomUUID()}.webp`;

    await fs.writeFile(
        path.join(carpeta, nombre),
        imagen,
        { flag: 'wx' }
    );

    return {
        imagen: `/imgs/productos/${nombre}`
    };
};