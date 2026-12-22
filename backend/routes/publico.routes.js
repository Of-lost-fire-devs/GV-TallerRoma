const router = require('express').Router();
const Catalogo = require('../models/catalogo-publico.model');
const Suscripciones = require('../services/operations/suscripciones');
const limpiar = valor => typeof valor === 'string' ? valor.trim().slice(0, 80) : '';
const normalizar = valor => String(valor ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const incluye = (valor, filtro) => normalizar(valor).includes(normalizar(filtro));
const paginas = { '/': 'Inicio', '/catalogo': 'Repuestos', '/servicios': 'Servicios', '/presupuesto': 'Presupuesto', '/contacto': 'Contacto' };
const paneles = { admin:'/admin', tecnico:'/tecnico', cliente:'/cliente' };
router.use((req, res, next) => {
    res.locals.panelUrl = paneles[req.usuario?.rol] || '/login';
    next();
});

router.get(Object.keys(paginas).filter(r => r !== '/presupuesto'), async (req, res) => {
    const pagina = req.path.replace(/\/$/, '') || '/';
    const [listado,planesPublicos,plan] = await Promise.all([
        ['/', '/catalogo'].includes(pagina) ? Catalogo.listado(pagina === '/') : [],
        pagina === '/' ? Suscripciones.planesPublicos() : [],
        pagina === '/contacto' ? Suscripciones.planPublico(req.query.plan) : null
    ]);
    const categorias = [...new Set(listado.map(p => p.categoria))].sort((a, b) => a.localeCompare(b, 'es'));
    const filtros = Object.fromEntries(['q', 'categoria', 'vehiculo', 'anio'].map(k => [k, limpiar(req.query[k])]));
    const coincide = p => {
        const texto = `${p.codigo} ${p.nombre} ${p.marca} ${p.descripcion ?? ''}`;
        return filtros.q.split(/\s+/).every(palabra => incluye(texto, palabra))
            && (!filtros.categoria || p.categoria === filtros.categoria)
            && ((!filtros.vehiculo && !filtros.anio) || p.vehiculos.some(v =>
                incluye(`${v.marca} ${v.modelo}`, filtros.vehiculo)
                && (!filtros.anio || /^\d{4}$/.test(filtros.anio) && v.desde <= +filtros.anio && v.hasta >= +filtros.anio)));
    };
    const productos = pagina === '/' ? listado : listado.filter(coincide);
    const porCodigo = new Map(listado.map(p => [p.codigo, p]));
    const elegidos = pagina === '/catalogo' ? Catalogo.codigosSeleccion(req.query.repuesto)
        .filter(codigo => porCodigo.has(codigo)).map(codigo => ({ ...porCodigo.get(codigo), cantidad: Catalogo.cantidad(req.query, codigo) })) : [];
    return res.render('publico/index', { pagina, paginas, productos, categorias, filtros, elegidos,
        planesPublicos, planConsulta: plan?.nombre,
        cupoSeleccion: Catalogo.maximoSeleccion, maximaCantidad: Catalogo.maximaCantidad, consultaCatalogo: Catalogo.parametros(elegidos), hayCatalogo: listado.length > 0 });
});

router.get('/presupuesto', async (req, res) => {
    const productos = await Catalogo.seleccion(req.query.repuesto, req.query);
    const consulta = Catalogo.parametros(productos);
    return res.render('publico/index', {
        pagina: '/presupuesto', paginas, productos,
        continuar: (req.usuario?.rol === 'cliente' ? '/cliente/presupuestos/nuevo' : '/login') + '?' + consulta,
        registro: '/registro?' + consulta,
        volverCatalogo: '/catalogo?' + consulta
    });
});

module.exports = router;
