const Category = require('../models/category.model');
const Brand = require('../models/brand.model');
const Vehicle = require('../models/vehicle.model');
const V = require('../utils/validation');

const guardar = async operacion => {
    try {
        return await operacion();
    } catch (error) {
        if (error.code === '23505')
            V.error('Este registro ya existe.', 409);

        throw error;
    }
};

const clasificacion = (modelo, campo) => ({
    listar: () => modelo.listar(),

    crear: async datos => {
        const nombre = V.texto(datos.nombre, campo, 100);

        return guardar(() => modelo.crear(nombre));
    },

    actualizar: async (id, datos) => {
        const identificador = V.id(id);
        const nombre = V.texto(datos.nombre, campo, 100);

        const resultado = await guardar(() =>
            modelo.actualizar(identificador, nombre)
        );

        if (!resultado)
            V.error('Registro no encontrado.', 404);

        return resultado;
    }
});

const tiposVehiculos = new Set([
    'auto',
    'moto',
    'camioneta',
    'camion',
    'utilitario',
    'otro'
]);

const validarVehiculo = datos => {
    const tipo = V.texto(datos.tipo, 'Tipo de vehículo', 30)
        .toLowerCase();

    if (!tiposVehiculos.has(tipo))
        V.error('El tipo de vehículo no es válido.');

    return {
        marca: V.texto(datos.marca, 'Marca del vehículo', 100),
        modelo: V.texto(datos.modelo, 'Modelo del vehículo', 100),
        tipo
    };
};

exports.categorias = clasificacion(Category, 'Categoría');

exports.marcas = clasificacion(Brand, 'Marca');

exports.vehiculos = {
    listar: () => Vehicle.listar(),

    crear: async datos => {
        const vehiculo = validarVehiculo(datos);

        return guardar(() => Vehicle.crear(vehiculo));
    },

    actualizar: async (id, datos) => {
        const identificador = V.id(id);
        const vehiculo = validarVehiculo(datos);

        const resultado = await guardar(() =>
            Vehicle.actualizar(identificador, vehiculo)
        );

        if (!resultado)
            V.error('Vehículo no encontrado.', 404);

        return resultado;
    }
};