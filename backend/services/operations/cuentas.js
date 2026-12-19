const bcrypt = require('bcrypt');
const V = require('../../utils/validation');
const { filas, uno, existe } = require("./queries");

exports.configuracion = async () => ({ tecnicos: await filas("SELECT id,nombre,usuario,email,activo FROM usuarios WHERE rol='tecnico' ORDER BY nombre") });
exports.crearTecnico = async d => {
    const nombre=V.texto(d.nombre,'Nombre',100), usuario=V.texto(d.usuario,'Usuario',50).toLowerCase();
    const email=V.texto(d.email,'Correo',254).toLowerCase();
    if (!/^[a-z0-9_.-]{3,50}$/.test(usuario)) V.error('Usuario no válido.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) V.error('Correo no válido.');
    const clave=d.password;
    if (typeof clave!=='string'||clave.length<12||Buffer.byteLength(clave,'utf8')>72)
        V.error('La contraseña debe tener al menos 12 caracteres y hasta 72 bytes.');
    return uno("INSERT INTO usuarios(nombre,usuario,email,password_hash,rol) VALUES($1,$2,$3,$4,'tecnico') RETURNING id",
        [nombre,usuario,email,await bcrypt.hash(clave,12)]);
};
exports.estadoTecnico = async (d,id) => existe(await uno(
    "UPDATE usuarios SET activo=$2 WHERE id=$1 AND rol='tecnico' RETURNING id",
    [V.id(id),V.booleano(d.activo)]),'Técnico no encontrado.');
exports.notificaciones = async usuario => ({ notificaciones: await filas("SELECT * FROM notificaciones WHERE usuario_id=$1 ORDER BY id DESC LIMIT 200",[usuario]) });
exports.leerNotificacion = async (d,id,usuario) => existe(await uno(
    'UPDATE notificaciones SET leida=TRUE WHERE id=$1 AND usuario_id=$2 RETURNING id',[V.id(id),usuario]),
    'Notificación no encontrada.');
