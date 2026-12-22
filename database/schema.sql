SET client_encoding = 'UTF8';

BEGIN;

-- PROTECCION DE BASE DE DATOS

DO $$
BEGIN
    IF current_database() <> 'taller_roma'
        OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;


-- USUARIOS DEL SISTEMA

CREATE TABLE usuarios (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    usuario VARCHAR(50) NOT NULL,
    email VARCHAR(254) NOT NULL,
    telefono VARCHAR(30),
    password_hash TEXT NOT NULL,
    rol VARCHAR(20) NOT NULL DEFAULT 'cliente'
        CHECK (rol IN ('admin', 'tecnico', 'cliente')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX usuarios_email_unico ON usuarios(LOWER(email));
CREATE UNIQUE INDEX usuarios_nombre_unico ON usuarios(LOWER(usuario));


-- CLIENTES DEL TALLER

CREATE TABLE clientes (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo VARCHAR(20) NOT NULL DEFAULT 'particular'
        CHECK (tipo IN ('particular', 'empresa')),
    nombre VARCHAR(150) NOT NULL,
    documento VARCHAR(50),
    contacto VARCHAR(100),
    telefono VARCHAR(30),
    email VARCHAR(254),
    direccion VARCHAR(250),
    observaciones TEXT,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- CATEGORIAS Y MARCAS

CREATE TABLE categorias (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE marcas (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE
);


-- CATALOGO DE VEHICULOS Y MAQUINARIA

CREATE TABLE vehiculos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    marca VARCHAR(100) NOT NULL,
    modelo VARCHAR(100) NOT NULL,
    tipo VARCHAR(30) CHECK (tipo IN (
        'auto', 'moto', 'camioneta', 'camion',
        'utilitario', 'tractor', 'excavadora',
        'grua', 'maquinaria', 'otro'
    )),
    UNIQUE (marca, modelo)
);


-- VEHICULOS FISICOS DE CLIENTES

CREATE TABLE vehiculos_clientes (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    vehiculo_id INTEGER NOT NULL REFERENCES vehiculos(id),
    anio SMALLINT CHECK (anio BETWEEN 1900 AND 2200),
    patente VARCHAR(30),
    numero_serie VARCHAR(100),
    color VARCHAR(50),
    kilometraje INTEGER CHECK (kilometraje >= 0),
    horas_uso NUMERIC(12,2) CHECK (horas_uso >= 0),
    observaciones TEXT,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- REPUESTOS E INSUMOS

CREATE TABLE productos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(50) NOT NULL UNIQUE,
    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    categoria_id INTEGER NOT NULL REFERENCES categorias(id),
    marca_id INTEGER NOT NULL REFERENCES marcas(id),
    precio NUMERIC(12,2) NOT NULL CHECK (precio >= 0),
    costo NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (costo >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    stock_minimo INTEGER NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
    unidad VARCHAR(30) NOT NULL DEFAULT 'unidad',
    ubicacion VARCHAR(100),
    aplicacion VARCHAR(20) NOT NULL DEFAULT 'ambos'
        CHECK (aplicacion IN ('liviano', 'pesado', 'ambos')),
    imagen TEXT,
    visibilidad VARCHAR(12) NOT NULL DEFAULT 'interna' CHECK (visibilidad IN ('interna', 'catalogo', 'destacado')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- COMPATIBILIDADES

CREATE TABLE compatibilidades (
    producto_id INTEGER REFERENCES productos(id) ON DELETE CASCADE,
    vehiculo_id INTEGER REFERENCES vehiculos(id),
    desde SMALLINT CHECK (desde >= 1900),
    hasta SMALLINT CHECK (hasta >= desde),
    PRIMARY KEY (producto_id, vehiculo_id, desde, hasta)
);


-- ORDENES DE TRABAJO

CREATE TABLE ordenes_trabajo (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vehiculo_cliente_id INTEGER NOT NULL REFERENCES vehiculos_clientes(id),
    tecnico_id INTEGER REFERENCES usuarios(id),
    creado_por INTEGER NOT NULL REFERENCES usuarios(id),
    tipo VARCHAR(20) NOT NULL DEFAULT 'reparacion'
        CHECK (tipo IN ('reparacion', 'mantenimiento', 'diagnostico')),
    estado VARCHAR(30) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN (
            'pendiente', 'diagnostico', 'en_proceso',
            'esperando_repuestos', 'listo', 'entregado', 'cancelado'
        )),
    motivo TEXT NOT NULL,
    diagnostico TEXT,
    trabajo_realizado TEXT,
    progreso SMALLINT NOT NULL DEFAULT 0
        CHECK (progreso BETWEEN 0 AND 100),
    mano_obra NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (mano_obra >= 0),
    costo_estimado NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (costo_estimado >= 0),
    fecha_estimada TIMESTAMPTZ,
    fecha_finalizacion TIMESTAMPTZ,
    recibido_en TIMESTAMPTZ,
    recibido_por INTEGER REFERENCES usuarios(id),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- HISTORIAL DE ORDENES

CREATE TABLE historial_ordenes (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id INTEGER NOT NULL REFERENCES ordenes_trabajo(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    estado_anterior VARCHAR(30),
    estado_nuevo VARCHAR(30) NOT NULL,
    progreso SMALLINT CHECK (progreso BETWEEN 0 AND 100),
    observaciones TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- FOTOGRAFIAS DE REPARACIONES

CREATE TABLE fotos_ordenes (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id INTEGER NOT NULL REFERENCES ordenes_trabajo(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    imagen TEXT NOT NULL,
    descripcion VARCHAR(250),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- REPUESTOS UTILIZADOS

CREATE TABLE orden_repuestos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id INTEGER NOT NULL REFERENCES ordenes_trabajo(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_unitario NUMERIC(12,2) NOT NULL CHECK (precio_unitario >= 0),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- MOVIMIENTOS DE INVENTARIO

CREATE TABLE movimientos_stock (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    orden_id INTEGER REFERENCES ordenes_trabajo(id),
    tipo VARCHAR(20) NOT NULL
        CHECK (tipo IN ('entrada', 'salida', 'ajuste', 'devolucion')),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    stock_anterior INTEGER NOT NULL CHECK (stock_anterior >= 0),
    stock_nuevo INTEGER NOT NULL CHECK (stock_nuevo >= 0),
    motivo VARCHAR(250),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ESTADOS DE PRESUPUESTOS

CREATE TABLE estados_presupuesto (
    id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(30) NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL
);


-- PRESUPUESTOS

CREATE TABLE presupuestos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id INTEGER REFERENCES clientes(id),
    orden_id INTEGER REFERENCES ordenes_trabajo(id),
    usuario_id INTEGER REFERENCES usuarios(id),
    nombre_invitado VARCHAR(100),
    email_invitado VARCHAR(254),
    telefono_invitado VARCHAR(30),
    estado_id SMALLINT NOT NULL REFERENCES estados_presupuesto(id),
    observaciones TEXT,
    visto_en TIMESTAMPTZ,
    visto_por INTEGER REFERENCES usuarios(id),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        cliente_id IS NOT NULL
        OR (
            usuario_id IS NOT NULL
            AND nombre_invitado IS NULL
            AND email_invitado IS NULL
            AND telefono_invitado IS NULL
        )
        OR (
            usuario_id IS NULL
            AND nombre_invitado IS NOT NULL
            AND email_invitado IS NOT NULL
        )
    )
);

CREATE TABLE presupuesto_detalles (
    presupuesto_id INTEGER REFERENCES presupuestos(id),
    producto_id INTEGER REFERENCES productos(id),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_unitario NUMERIC(12,2) NOT NULL CHECK (precio_unitario >= 0),
    cantidad_confirmada INTEGER CHECK (cantidad_confirmada BETWEEN 0 AND cantidad),
    precio_confirmado NUMERIC(12,2) CHECK (precio_confirmado >= 0),
    PRIMARY KEY (presupuesto_id, producto_id)
);


-- HISTORIAL DE PRESUPUESTOS

CREATE TABLE historial_estados (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    presupuesto_id INTEGER NOT NULL REFERENCES presupuestos(id),
    estado_id SMALLINT NOT NULL REFERENCES estados_presupuesto(id),
    usuario_id INTEGER REFERENCES usuarios(id),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE respuestas (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    presupuesto_id INTEGER NOT NULL UNIQUE REFERENCES presupuestos(id),
    admin_id INTEGER NOT NULL REFERENCES usuarios(id),
    mensaje TEXT NOT NULL,
    decision VARCHAR(12) CHECK (decision IN ('aceptado','rechazado')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- COBROS

CREATE TABLE pagos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id INTEGER REFERENCES ordenes_trabajo(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    monto NUMERIC(12,2) NOT NULL CHECK (monto > 0),
    metodo VARCHAR(30) NOT NULL CHECK (metodo IN (
        'efectivo', 'transferencia', 'tarjeta', 'otro'
    )),
    monto_entregado NUMERIC(12,2) CHECK (monto_entregado >= monto),
    tipo_tarjeta VARCHAR(10) CHECK (tipo_tarjeta IS NULL OR (metodo = 'tarjeta' AND tipo_tarjeta IN ('debito','credito'))),
    referencia VARCHAR(150),
    operacion_id UUID,
    anulado_en TIMESTAMPTZ,
    anulado_por INTEGER REFERENCES usuarios(id),
    motivo_anulacion VARCHAR(250),
    observaciones TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE UNIQUE INDEX pagos_operacion_idx ON pagos(operacion_id);


CREATE TABLE pago_productos (
    pago_id INTEGER NOT NULL REFERENCES pagos(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    codigo VARCHAR(50) NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_unitario NUMERIC(12,2) NOT NULL CHECK (precio_unitario >= 0),
    PRIMARY KEY (pago_id, producto_id)
);

CREATE INDEX pagos_creado_en_idx ON pagos(creado_en);
CREATE INDEX pagos_orden_vigente_idx ON pagos(orden_id) WHERE anulado_en IS NULL;


-- PLANES CLUB AUXILIO

CREATE TABLE planes (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    descripcion TEXT,
    precio_mensual NUMERIC(12,2) NOT NULL CHECK (precio_mensual >= 0),
    cobertura_km INTEGER CHECK (cobertura_km >= 0),
    beneficios TEXT,
    publicado BOOLEAN NOT NULL DEFAULT FALSE,
    orden_publico INTEGER NOT NULL DEFAULT 0 CHECK (orden_publico >= 0),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- SUSCRIPCIONES

CREATE TABLE suscripciones (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vehiculo_cliente_id INTEGER REFERENCES vehiculos_clientes(id),
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    mensual BOOLEAN NOT NULL DEFAULT FALSE,
    plan_id INTEGER NOT NULL REFERENCES planes(id),
    precio_mensual NUMERIC(12,2) NOT NULL CHECK (precio_mensual >= 0),
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN ('pendiente', 'activa', 'vencida', 'cancelada')),
    fecha_inicio DATE,
    fecha_vencimiento DATE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (fecha_vencimiento >= fecha_inicio)
);


CREATE INDEX suscripciones_cliente_idx ON suscripciones(cliente_id);

ALTER TABLE pagos
    ADD COLUMN suscripcion_id INTEGER REFERENCES suscripciones(id),
    ADD COLUMN periodo_desde DATE,
    ADD COLUMN periodo_hasta DATE,
    ADD CONSTRAINT pagos_periodo_suscripcion_chk CHECK (
        (suscripcion_id IS NULL AND periodo_desde IS NULL AND periodo_hasta IS NULL)
        OR (suscripcion_id IS NOT NULL AND orden_id IS NULL AND periodo_desde IS NOT NULL
            AND periodo_hasta IS NOT NULL AND periodo_hasta>periodo_desde)
    );

CREATE UNIQUE INDEX pagos_suscripcion_periodo_idx
    ON pagos(suscripcion_id,periodo_desde) WHERE suscripcion_id IS NOT NULL AND anulado_en IS NULL;

CREATE VIEW suscripciones_vigencia AS
SELECT s.*,
    (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS hoy,
    cobro.pagado_hasta,
    CASE WHEN s.mensual THEN COALESCE(cobro.pagado_hasta,s.fecha_inicio) END AS proximo_pago
FROM suscripciones s
LEFT JOIN LATERAL (
    SELECT MAX(p.periodo_hasta) AS pagado_hasta
    FROM pagos p WHERE p.suscripcion_id=s.id AND p.anulado_en IS NULL
) cobro ON s.mensual;


-- ASISTENCIA VIAL

CREATE TABLE asistencias (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vehiculo_cliente_id INTEGER NOT NULL REFERENCES vehiculos_clientes(id),
    suscripcion_id INTEGER REFERENCES suscripciones(id),
    tecnico_id INTEGER REFERENCES usuarios(id),
    creado_por INTEGER NOT NULL REFERENCES usuarios(id),
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN (
        'grua', 'traslado', 'bateria', 'neumatico',
        'cerrajeria', 'mecanica', 'otro'
    )),
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN (
            'pendiente', 'en_camino', 'en_servicio',
            'finalizado', 'cancelado'
        )),
    ubicacion VARCHAR(250) NOT NULL,
    destino VARCHAR(250),
    distancia_km NUMERIC(10,2) CHECK (distancia_km >= 0),
    descripcion TEXT,
    costo NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (costo >= 0),
    fecha_finalizacion TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- CAJA INTERNA

CREATE TABLE caja_retiros (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    monto NUMERIC(12,2) NOT NULL CHECK (monto > 0),
    concepto VARCHAR(150) NOT NULL CHECK (LENGTH(BTRIM(concepto)) > 0),
    operacion_id UUID NOT NULL UNIQUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    anulado_en TIMESTAMPTZ,
    anulado_por INTEGER REFERENCES usuarios(id),
    motivo_anulacion VARCHAR(250)
);

CREATE INDEX caja_retiros_fecha_idx ON caja_retiros(creado_en DESC);
CREATE INDEX asistencias_fecha_idx ON asistencias(creado_en DESC);
CREATE INDEX pagos_fecha_activos_idx ON pagos(creado_en DESC) WHERE anulado_en IS NULL;
-- NOTIFICACIONES

CREATE TABLE notificaciones (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    presupuesto_id INTEGER REFERENCES presupuestos(id),
    orden_id INTEGER REFERENCES ordenes_trabajo(id),
    titulo VARCHAR(150) NOT NULL,
    mensaje TEXT NOT NULL,
    leida BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- INDICES

CREATE INDEX vehiculos_tipo_idx ON vehiculos(tipo);
CREATE INDEX vehiculos_clientes_cliente_idx ON vehiculos_clientes(cliente_id);
CREATE INDEX vehiculos_clientes_modelo_idx ON vehiculos_clientes(vehiculo_id);

CREATE INDEX productos_categoria_idx ON productos(categoria_id);
CREATE INDEX productos_marca_idx ON productos(marca_id);
CREATE INDEX compatibilidades_vehiculo_idx ON compatibilidades(vehiculo_id);

CREATE INDEX ordenes_vehiculo_idx ON ordenes_trabajo(vehiculo_cliente_id);
CREATE INDEX ordenes_tecnico_idx ON ordenes_trabajo(tecnico_id);
CREATE INDEX ordenes_estado_idx ON ordenes_trabajo(estado);
CREATE INDEX ordenes_fecha_idx ON ordenes_trabajo(creado_en DESC);

CREATE INDEX historial_ordenes_idx ON historial_ordenes(orden_id);
CREATE INDEX fotos_ordenes_idx ON fotos_ordenes(orden_id);
CREATE INDEX orden_repuestos_orden_idx ON orden_repuestos(orden_id);
CREATE INDEX orden_repuestos_producto_idx ON orden_repuestos(producto_id);
CREATE INDEX movimientos_producto_idx ON movimientos_stock(producto_id, creado_en DESC);

CREATE INDEX presupuestos_cliente_idx ON presupuestos(cliente_id);
CREATE INDEX presupuestos_orden_idx ON presupuestos(orden_id);
CREATE INDEX presupuestos_usuario_idx ON presupuestos(usuario_id);
CREATE INDEX presupuestos_estado_idx ON presupuestos(estado_id);
CREATE INDEX presupuestos_fecha_idx ON presupuestos(creado_en DESC);
CREATE INDEX detalles_producto_idx ON presupuesto_detalles(producto_id);
CREATE INDEX historial_presupuesto_idx ON historial_estados(presupuesto_id);

CREATE INDEX pagos_orden_idx ON pagos(orden_id);
CREATE INDEX asistencias_vehiculo_idx ON asistencias(vehiculo_cliente_id);
CREATE INDEX asistencias_estado_idx ON asistencias(estado);
CREATE INDEX suscripciones_vehiculo_idx ON suscripciones(vehiculo_cliente_id);
CREATE INDEX suscripciones_plan_idx ON suscripciones(plan_id);

CREATE INDEX notificaciones_pendientes_idx
    ON notificaciones(usuario_id, creado_en DESC)
    WHERE leida = FALSE;

-- PORTAL DE CLIENTES

ALTER TABLE usuarios
    ADD COLUMN cliente_id INTEGER REFERENCES clientes(id),
    ADD COLUMN clave_temporal BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN version_credenciales INTEGER NOT NULL DEFAULT 0;

ALTER TABLE usuarios ADD CONSTRAINT usuarios_cliente_rol
    CHECK (cliente_id IS NULL OR rol = 'cliente');

CREATE UNIQUE INDEX usuarios_cliente_unico ON usuarios(cliente_id);

ALTER TABLE respuestas ADD COLUMN visible_cliente BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE notas_cliente_orden (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id INTEGER NOT NULL REFERENCES ordenes_trabajo(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    mensaje VARCHAR(2000) NOT NULL CHECK (length(trim(mensaje)) > 0),
    leida_en TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX notas_cliente_orden_idx ON notas_cliente_orden(orden_id, usuario_id, id DESC);
CREATE INDEX notas_cliente_pendientes_idx ON notas_cliente_orden(id DESC) WHERE leida_en IS NULL;

COMMIT;
