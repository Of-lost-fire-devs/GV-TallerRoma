const Product = require('../models/product.model');
const Category = require('../models/category.model');
const Brand = require('../models/brand.model');
const Vehicle = require('../models/vehicle.model');
const V = require('../utils/validation');

const validarImagen = valor => {
    const imagen = V.texto(valor, 'Imagen', 500, false);

    if (imagen && !/^\/imgs\/productos\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(imagen))
        V.error('La ruta de la imagen no es válida.');

    return imagen;
};

const validarProducto = async datos => {
    const producto = {
        codigo: V.texto(datos.codigo, 'Código', 50).toUpperCase(),
        nombre: V.texto(datos.nombre, 'Nombre', 150),
        descripcion: V.texto(datos.descripcion, 'Descripción', 5000, false),
        categoria_id: V.id(datos.categoria_id, 'Categoría'),
        marca_id: V.id(datos.marca_id, 'Marca'),
        precio: V.precio(datos.precio),
        imagen: validarImagen(datos.imagen)
    };

    if (!/^[A-Z0-9_-]+$/.test(producto.codigo))
        V.error('El código solo admite letras, números, guiones y guiones bajos.');

    const [categoria, marca] = await Promise.all([
        Category.buscarPorId(producto.categoria_id),
        Brand.buscarPorId(producto.marca_id)
    ]);

    if (!categoria) V.error('La categoría no existe.');
    if (!marca) V.error('La marca no existe.');

    return producto;
};

const buscarProducto = async id => {
    const producto = await Product.buscarPorId(V.id(id));

    if (!producto) V.error('Producto no encontrado.', 404);

    return producto;
};

const guardar = async operacion => {
    try {
        return await operacion();
    } catch (error) {
        if (error.code === '23505')
            V.error('Ya existe un producto con ese código.', 409);

        if (error.code === '23503')
            V.error('La categoría o marca seleccionada no existe.');

        throw error;
    }
};

exports.listar = () => Product.listar();

exports.listarActivos = () => Product.listarActivos();

exports.estadisticas = () => Product.estadisticas();

exports.buscarPorId = buscarProducto;

exports.crear = async datos => {
    const producto = await validarProducto(datos);

    producto.stock = V.entero(datos.stock, 'Stock inicial');

    return guardar(() => Product.crear(producto));
};

exports.actualizar = async (id, datos) => {
    const actual = await buscarProducto(id);
    const producto = await validarProducto(datos);

    const actualizado = await guardar(() =>
        Product.actualizar(actual.id, producto)
    );

    if (!actualizado)
        V.error('Producto no encontrado.', 404);

    return actualizado;
};

exports.cambiarEstado = async (id, activo) => {
    const producto = await buscarProducto(id);

    return Product.cambiarEstado(
        producto.id, V.booleano(activo)
    );
};

exports.listarCompatibilidades = async id => {
    const producto = await buscarProducto(id);

    return Product.listarCompatibilidades(producto.id);
};

const validarCompatibilidad = datos => {
    const vehiculoId = V.id(datos.vehiculo_id, 'Vehículo');
    const desde = V.entero(datos.desde, 'Año desde', 1900, 2100);
    const hasta = V.entero(datos.hasta, 'Año hasta', desde, 2100);

    return { vehiculoId, desde, hasta };
};

exports.agregarCompatibilidad = async (id, datos) => {
    const producto = await buscarProducto(id);
    const { vehiculoId, desde, hasta } = validarCompatibilidad(datos);

    if (!await Vehicle.buscarPorId(vehiculoId))
        V.error('El vehículo seleccionado no existe.');

    const resultado = await Product.agregarCompatibilidad(
        producto.id, vehiculoId, desde, hasta
    );

    if (!resultado)
        V.error('Esta compatibilidad ya está registrada.', 409);

    return resultado;
};

exports.quitarCompatibilidad = async (id, datos) => {
    const producto = await buscarProducto(id);
    const { vehiculoId, desde, hasta } = validarCompatibilidad(datos);

    const eliminado = await Product.quitarCompatibilidad(
        producto.id, vehiculoId, desde, hasta
    );

    if (!eliminado)
        V.error('Compatibilidad no encontrada.', 404);

    return eliminado;
};

exports.eliminar = async id => {
    const producto = await buscarProducto(id);

    try {
        const eliminado = await Product.eliminar(producto.id);

        if (!eliminado)
            V.error('Producto no encontrado.', 404);

        return { eliminado: true };

    } catch (error) {
        if (error.code === '23503')
            V.error(
                'El producto tiene registros comerciales asociados. Podés desactivarlo, pero no eliminarlo.',
                409
            );

        throw error;
    }
};