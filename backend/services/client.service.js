const Client = require('../models/client.model');
const ClientVehicle = require('../models/client-vehicle.model');
const Vehicle = require('../models/vehicle.model');
const V = require('../utils/validation');

const tiposVehiculo = [
    'auto', 'moto', 'camioneta', 'camion',
    'utilitario', 'tractor', 'excavadora',
    'grua', 'maquinaria', 'otro'
];

const opcional = (valor, campo, max) =>
    V.texto(valor, campo, max, false);

const enteroOpcional = (valor, campo, min, max) =>
    valor == null || valor === ''
        ? null
        : V.entero(valor, campo, min, max);

const validarObjeto = datos => {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos))
        V.error('Los datos enviados no son válidos.');
};

const encontrado = (registro, nombre) => {
    if (!registro)
        V.error(`${nombre} no encontrado.`, 404);

    return registro;
};

function validarCliente(datos) {
    validarObjeto(datos);

    const tipo = V.texto(datos.tipo, 'Tipo de cliente', 20);
    const email = opcional(datos.email, 'Correo', 254);

    if (!['particular', 'empresa'].includes(tipo))
        V.error('Tipo de cliente no válido.');

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        V.error('El correo electrónico no es válido.');

    return {
        tipo,
        nombre: V.texto(datos.nombre, 'Nombre', 150),
        documento: opcional(datos.documento, 'Documento', 50),
        contacto: Object.hasOwn(datos, 'contacto') ? opcional(datos.contacto, 'Contacto', 100) : undefined,
        telefono: opcional(datos.telefono, 'Teléfono', 30),
        email: email?.toLowerCase() || null,
        direccion: opcional(datos.direccion, 'Dirección', 250),
        observaciones: opcional(datos.observaciones, 'Observaciones', 2000)
    };
}

async function validarVehiculo(datos) {
    validarObjeto(datos);

    const vehiculoId = V.id(datos.vehiculo_id, 'Modelo');
    const patente = opcional(datos.patente, 'Patente', 30);
    const serie = opcional(datos.numero_serie, 'Número de serie', 100);

    encontrado(await Vehicle.buscarPorId(vehiculoId), 'Modelo');

    if (!patente && !serie)
        V.error('Ingresá una patente o un número de serie.');

    return {
        vehiculo_id: vehiculoId,
        anio: enteroOpcional(
            datos.anio, 'Año', 1900, new Date().getFullYear() + 1
        ),
        patente: patente?.toUpperCase() || null,
        numero_serie: serie?.toUpperCase() || null,
        color: opcional(datos.color, 'Color', 50),
        kilometraje: enteroOpcional(
            datos.kilometraje, 'Kilometraje', 0, 2147483647
        ),
        horas_uso: !Object.hasOwn(datos, 'horas_uso') ? undefined
            : datos.horas_uso == null || datos.horas_uso === '' ? null : V.precio(datos.horas_uso),
        observaciones: opcional(datos.observaciones, 'Observaciones', 2000)
    };
}


// CLIENTES

exports.listar = async () => {
    const [clientes, estadisticas] = await Promise.all([
        Client.listar(),
        Client.estadisticas()
    ]);

    return { clientes, estadisticas };
};

exports.detalle = async id => {
    id = V.id(id);

    const cliente = encontrado(
        await Client.buscarPorId(id), 'Cliente'
    );

    const vehiculos = await ClientVehicle.listarPorCliente(id);

    return { cliente, vehiculos };
};

exports.crear = datos =>
    Client.crear(validarCliente(datos));

exports.actualizar = async (id, datos) =>
    encontrado(
        await Client.actualizar(V.id(id), validarCliente(datos)),
        'Cliente'
    );

exports.cambiarEstado = async (id, activo) =>
    encontrado(
        await Client.cambiarEstado(V.id(id), V.booleano(activo)),
        'Cliente'
    );


// VEHICULOS FISICOS

exports.crearVehiculo = async (clienteId, datos) => {
    clienteId = V.id(clienteId, 'Cliente');

    const cliente = encontrado(
        await Client.buscarPorId(clienteId), 'Cliente'
    );

    if (!cliente.activo)
        V.error('El cliente está desactivado.', 409);

    const vehiculo = await ClientVehicle.crear(
        clienteId, await validarVehiculo(datos)
    );

    if (!vehiculo)
        V.error('El cliente ya no está activo.', 409);

    return vehiculo;
};

exports.actualizarVehiculo = async (id, datos) =>
    encontrado(
        await ClientVehicle.actualizar(
            V.id(id), await validarVehiculo(datos)
        ),
        'Vehículo'
    );

exports.cambiarEstadoVehiculo = async (id, activo) =>
    encontrado(
        await ClientVehicle.cambiarEstado(
            V.id(id), V.booleano(activo)
        ),
        'Vehículo'
    );


// CATALOGO DE MODELOS

exports.listarModelos = () => Vehicle.listar();

exports.crearModelo = async datos => {
    validarObjeto(datos);

    const marca = V.texto(datos.marca, 'Marca', 100);
    const modelo = V.texto(datos.modelo, 'Modelo', 100);
    const tipo = V.texto(datos.tipo, 'Tipo', 30);

    if (!tiposVehiculo.includes(tipo))
        V.error('Tipo de vehículo no válido.');

    try {
        return await Vehicle.crear({ marca, modelo, tipo });
    } catch (error) {
        if (error.code === '23505')
            V.error('La marca y el modelo ya existen.', 409);

        throw error;
    }
};