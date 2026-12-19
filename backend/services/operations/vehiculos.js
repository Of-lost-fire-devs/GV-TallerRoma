const V = require('../../utils/validation');
const { filas, uno, existe, seleccion } = require("./queries");

const tiposVehiculo = ['auto','moto','camioneta','camion','utilitario','tractor','excavadora','grua','maquinaria','otro'];

const datosVeh = d => [V.texto(d.marca,'Marca',100), V.texto(d.modelo,'Modelo',100),
    seleccion(d.tipo,tiposVehiculo,'Tipo de vehículo')];
exports.vehiculos = async () => ({ modelos: await filas('SELECT * FROM vehiculos ORDER BY marca,modelo'), tiposVehiculo });
exports.crearModelo = d => uno('INSERT INTO vehiculos(marca,modelo,tipo) VALUES($1,$2,$3) RETURNING id', datosVeh(d));
exports.editarModelo = async (d,id) => existe(await uno(
    'UPDATE vehiculos SET marca=$1,modelo=$2,tipo=$3 WHERE id=$4 RETURNING id',
    [...datosVeh(d),V.id(id)]), 'Modelo no encontrado.');
