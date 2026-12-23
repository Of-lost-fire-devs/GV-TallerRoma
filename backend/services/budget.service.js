const Budget = require('../models/budget.model');
const V = require('../utils/validation');

// VALIDACIONES GENERALES

function validarObjeto(datos, mensaje) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
        V.error(mensaje);
    }
}

function validarAdmin(usuario) {
    if (!usuario || usuario.rol !== 'admin') {
        V.error('Administrador no autorizado.', 403);
    }

    return V.id(usuario.id, 'Administrador');
}

function validarRevisor(usuario) {
    if (!['admin', 'tecnico'].includes(usuario?.rol)) {
        V.error('Revisor no autorizado.', 403);
    }
    return { id: V.id(usuario.id, 'Responsable'), rol: usuario.rol };
}

const tecnicoAsignado = usuario => usuario?.rol === 'tecnico' ? V.id(usuario.id, 'Técnico') : null;

function validarLista(productos, mensajeVacio, mensajeLimite) {
    if (!Array.isArray(productos) || !productos.length) V.error(mensajeVacio);
    if (productos.length > 100) V.error(mensajeLimite);
}

function validarDuplicado(registrados, valor, mensaje) {
    if (registrados.has(valor)) V.error(mensaje);
    registrados.add(valor);
}

// VALIDAR CLIENTE INVITADO

function validarInvitado(datos = {}) {
    validarObjeto(datos, 'Ingresá los datos de contacto.');

    const nombre = V.texto(datos.nombre, 'Nombre', 100);
    const email = V.texto(datos.email, 'Correo electrónico', 254).toLowerCase();
    const telefono = V.texto(datos.telefono, 'Teléfono', 30, false);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        V.error('El correo electrónico no es válido.');
    }

    if (telefono && !/^[+\d\s().-]{6,30}$/.test(telefono)) {
        V.error('El teléfono no es válido.');
    }

    return { nombre, email, telefono };
}

// VALIDAR PRODUCTOS SOLICITADOS

function validarProductos(productos) {
    validarLista(productos,
        'Seleccioná al menos un producto.',
        'La solicitud admite hasta 100 productos diferentes.');

    const registrados = new Set();

    return productos.map(item => {
        validarObjeto(item, 'Producto no válido.');

        const codigo = V.texto(item.codigo, 'Código del producto', 50).toUpperCase();
        const cantidad = V.entero(item.cantidad, 'Cantidad', 1);

        if (!/^[A-Z0-9_-]+$/.test(codigo)) {
            V.error('Código de producto no válido.');
        }

        validarDuplicado(registrados, codigo, `El producto ${codigo} está duplicado.`);

        return { codigo, cantidad };
    });
}

// CREAR PRESUPUESTO

exports.crear = async (datos, usuario = null) => {
    validarObjeto(datos, 'Solicitud no válida.');

    if (usuario && usuario.rol !== 'cliente') {
        V.error('Esta operación está reservada para clientes.', 403);
    }

    const usuarioId = usuario ? V.id(usuario.id) : null;
    const cliente = usuarioId ? null : validarInvitado(datos.cliente);
    const mensaje = V.texto(datos.mensaje, 'Observaciones', 2000, false);
    const productos = validarProductos(datos.productos);

    return Budget.crear({ usuarioId, cliente, mensaje, productos });
};

// CONSULTAS GENERALES

exports.listar = usuario => Budget.listar(tecnicoAsignado(usuario));
exports.estadisticas = usuario => Budget.estadisticas(tecnicoAsignado(usuario));
exports.listarEstados = () => Budget.listarEstados();
exports.listarPorUsuario = usuarioId => Budget.listarPorUsuario(V.id(usuarioId));

// DETALLE DEL PRESUPUESTO

exports.detalle = async (id, usuario) => {
    const presupuestoId = V.id(id);
    const presupuesto = await Budget.buscarPorId(presupuestoId, tecnicoAsignado(usuario));

    if (!presupuesto) V.error('Presupuesto no encontrado.', 404);

    const [productos, historial, respuesta] = await Promise.all([
        Budget.listarDetalles(presupuestoId),
        Budget.listarHistorial(presupuestoId),
        Budget.buscarRespuesta(presupuestoId)
    ]);

    return { presupuesto, productos, historial, respuesta };
};

exports.marcarVisto = (id, usuario) => Budget.marcarVisto(V.id(id, 'Presupuesto'), validarRevisor(usuario));

// VALIDAR REVISIÓN ADMINISTRATIVA

function validarRevision(productos, soloCantidades = false) {
    validarLista(productos,
        'Debés revisar al menos un producto.',
        'La revisión admite hasta 100 productos.');

    const registrados = new Set();

    return productos.map(item => {
        validarObjeto(item, 'Producto no válido.');

        const producto_id = V.id(item.producto_id, 'Producto');
        const cantidad_confirmada = V.entero(item.cantidad_confirmada, 'Cantidad confirmada', 0);
        const precio_confirmado = V.precio(item.precio_confirmado);

        validarDuplicado(registrados, producto_id,
            'Hay productos duplicados en la revisión.');

        return soloCantidades ? { producto_id, cantidad_confirmada, precio_visto: precio_confirmado }
            : { producto_id, cantidad_confirmada, precio_confirmado };
    });
}

// REVISIÓN ADMINISTRATIVA

exports.revisar = async (id, datos, usuario) => {
    const revisor = validarRevisor(usuario);
    validarObjeto(datos, 'Revisión no válida.');

    return Budget.revisar(
        V.id(id, 'Presupuesto'),
        revisor,
        validarRevision(datos.productos)
    );
};

// RESPUESTA ADMINISTRATIVA

exports.responder = async (id, datos, usuario) => {
    const revisor = validarRevisor(usuario);
    validarObjeto(datos, 'Respuesta no válida.');
    const decision = datos.decision ?? 'aceptado';
    if (!['aceptado', 'rechazado'].includes(decision)) V.error('Decisión no válida.');

    return Budget.responder(
        V.id(id, 'Presupuesto'),
        revisor,
        V.texto(datos.mensaje, 'Mensaje de respuesta', 2000),
        datos.publicar_cliente == null ? false : V.booleano(datos.publicar_cliente),
        decision,
        decision === 'aceptado' && datos.productos !== undefined ? validarRevision(datos.productos, true) : null
    );
};

// GESTIÓN DE ESTADOS ADMINISTRATIVOS

exports.cambiarEstado = async (id, datos, usuario) => {
    const adminId = validarAdmin(usuario);
    validarObjeto(datos, 'Cambio de estado no válido.');

    const presupuestoId = V.id(id, 'Presupuesto');
    const nuevoEstado = V.texto(datos.estado, 'Estado', 30).toLowerCase();

    if (!['listo', 'finalizado', 'cancelado'].includes(nuevoEstado)) {
        V.error('Estado administrativo no válido.');
    }

    return Budget.cambiarEstado(presupuestoId, adminId, nuevoEstado);
};
exports.crearInterno = (datos, usuario) => {
    const adminId = validarAdmin(usuario);
    const clienteId = V.id(datos.cliente_id, 'Cliente');
    const ordenId = datos.orden_id ? V.id(datos.orden_id, 'Orden') : null;
    const productos = productosDeFormulario(datos);
    return Budget.crear({ usuarioId: null, adminId, clienteId, ordenId,
        mensaje: V.texto(datos.mensaje, 'Observaciones', 2000, false), productos });
};


function productosDeFormulario(datos,max=100) {
    const codigos = [datos.codigo ?? []].flat(), cantidades = [datos.cantidad ?? []].flat();
    if (codigos.length !== cantidades.length || codigos.length > max) V.error('Productos no válidos.');
    return validarProductos(codigos.flatMap((codigo,i)=>codigo || cantidades[i]
        ? [{ codigo, cantidad: V.entero(cantidades[i],'Cantidad',1,max===10 ? 999 : 2147483647) }] : []));
}
exports.crearPortal = (datos,cuenta) => {
    if (cuenta.rol !== 'cliente' || !cuenta.cliente_id || cuenta.clave_temporal) V.error('Cuenta no autorizada.',403);
    return Budget.crear({
        usuarioId:cuenta.id,clienteId:cuenta.cliente_id,desdePortal:true,
        ordenId:datos.orden_id ? V.id(datos.orden_id,'Orden') : null,
        mensaje:V.texto(datos.mensaje,'Observaciones',2000,false),productos:productosDeFormulario(datos,10)
    });
};
exports.publicar = (id,usuario) => Budget.publicar(V.id(id,'Presupuesto'),validarAdmin(usuario));
