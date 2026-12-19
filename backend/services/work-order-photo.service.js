const path = require('path');
const fs = require('fs/promises');
const { randomUUID } = require('crypto');
const sharp = require('sharp');

const Photo = require('../models/work-order-photo.model');
const Order = require('../models/work-order.model');
const V = require('../utils/validation');

const DIRECTORIO = path.resolve(
    __dirname, '../../storage/reparaciones'
);

const FORMATOS = ['jpeg', 'png', 'webp'];
const MAXIMO_BYTES = 5 * 1024 * 1024;


// VALIDACIONES

function validarUsuario(usuario) {
    if (!usuario || usuario.rol !== 'admin')
        V.error('No tenés autorización.', 403);

    return V.id(usuario.id, 'Responsable');
}

async function obtenerOrden(id) {
    const orden = await Order.buscarPorId(id);

    if (!orden)
        V.error('La orden de trabajo no existe.', 404);

    return orden;
}


// CONSULTAS

exports.listar = async (ordenId, usuario) => {
    validarUsuario(usuario);

    ordenId = V.id(ordenId, 'Orden de trabajo');

    await obtenerOrden(ordenId);

    return Photo.listar(ordenId);
};


// PROCESAMIENTO Y ALMACENAMIENTO

exports.crear = async (ordenId, archivo, descripcion, usuario) => {
    const usuarioId = validarUsuario(usuario);

    ordenId = V.id(ordenId, 'Orden de trabajo');

    const orden = await obtenerOrden(ordenId);

    if (['entregado', 'cancelado'].includes(orden.estado))
        V.error('La orden no admite nuevas fotografías.', 409);

    if (!archivo || !Buffer.isBuffer(archivo.buffer))
        V.error('Seleccioná una fotografía.');

    if (archivo.buffer.length > MAXIMO_BYTES)
        V.error('La fotografía supera los 5 MB.', 413);

    descripcion = V.texto(
        descripcion, 'Descripción', 250, false
    );

    let imagen;

    try {
        const procesador = sharp(archivo.buffer, {
            limitInputPixels: 40000000
        });

        const metadata = await procesador.metadata();

        if (!FORMATOS.includes(metadata.format))
            V.error('El formato de imagen no está permitido.');

        imagen = await procesador
            .rotate()
            .resize({
                width: 1600,
                height: 1600,
                fit: 'inside',
                withoutEnlargement: true
            })
            .webp({ quality: 85 })
            .toBuffer();

    } catch (error) {
        if (error.status) throw error;

        V.error('La fotografía no es válida o está dañada.');
    }

    await fs.mkdir(DIRECTORIO, { recursive: true });

    const nombre = `${randomUUID()}.webp`;
    const destino = path.join(DIRECTORIO, nombre);

    await fs.writeFile(destino, imagen, { flag: 'wx' });

    try {
        const foto = await Photo.crear(
            ordenId, usuarioId, nombre, descripcion
        );

        if (!foto)
            V.error('La orden no admite fotografías.', 409);

        return foto;

    } catch (error) {
        await fs.unlink(destino).catch(console.error);
        throw error;
    }
};


// ACCESO PRIVADO

exports.obtenerArchivo = async (ordenId, fotoId, usuario) => {
    validarUsuario(usuario);

    const foto = await Photo.buscarPorId(
        V.id(ordenId, 'Orden de trabajo'),
        V.id(fotoId, 'Fotografía')
    );

    if (!foto)
        V.error('La fotografía no existe.', 404);

    if (!/^[a-f0-9-]{36}\.webp$/i.test(foto.imagen))
        V.error('El archivo no es válido.', 404);

    const archivo = path.join(DIRECTORIO, foto.imagen);

    try {
        await fs.access(archivo);

    } catch {
        V.error('El archivo no está disponible.', 404);
    }

    return archivo;
};