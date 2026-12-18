BEGIN;

-- USUARIOS

CREATE TABLE usuarios (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    usuario VARCHAR(50) NOT NULL,
    email VARCHAR(254) NOT NULL,
    telefono VARCHAR(30),
    password_hash TEXT NOT NULL,
    rol VARCHAR(20) NOT NULL DEFAULT 'cliente'
        CHECK (rol IN ('cliente', 'admin')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX usuarios_email_unico
    ON usuarios (LOWER(email));

CREATE UNIQUE INDEX usuarios_nombre_unico
    ON usuarios (LOWER(usuario));


-- CATALOGO

CREATE TABLE categorias (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE marcas (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE vehiculos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    marca VARCHAR(100) NOT NULL,
    modelo VARCHAR(100) NOT NULL,
    UNIQUE (marca, modelo)
);

CREATE TABLE productos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(50) NOT NULL UNIQUE,
    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    categoria_id INTEGER NOT NULL REFERENCES categorias(id),
    marca_id INTEGER NOT NULL REFERENCES marcas(id),
    precio NUMERIC(12,2) NOT NULL CHECK (precio >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    imagen TEXT,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE compatibilidades (
    producto_id INTEGER REFERENCES productos(id) ON DELETE CASCADE,
    vehiculo_id INTEGER REFERENCES vehiculos(id),
    desde SMALLINT CHECK (desde >= 1900),
    hasta SMALLINT CHECK (hasta >= desde),
    PRIMARY KEY (producto_id, vehiculo_id, desde, hasta)
);


-- ESTADOS

CREATE TABLE estados_presupuesto (
    id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(30) NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL
);


-- PRESUPUESTOS

CREATE TABLE presupuestos (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id INTEGER REFERENCES usuarios(id),
    nombre_invitado VARCHAR(100),
    email_invitado VARCHAR(254),
    telefono_invitado VARCHAR(30),
    estado_id SMALLINT NOT NULL REFERENCES estados_presupuesto(id),
    observaciones TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        (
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
    precio_unitario NUMERIC(12,2) NOT NULL
        CHECK (precio_unitario >= 0),
    cantidad_confirmada INTEGER
        CHECK (cantidad_confirmada BETWEEN 0 AND cantidad),
    precio_confirmado NUMERIC(12,2)
        CHECK (precio_confirmado >= 0),

    PRIMARY KEY (presupuesto_id, producto_id)
);


-- HISTORIAL

CREATE TABLE historial_estados (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    presupuesto_id INTEGER NOT NULL REFERENCES presupuestos(id),
    estado_id SMALLINT NOT NULL REFERENCES estados_presupuesto(id),
    usuario_id INTEGER REFERENCES usuarios(id),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- RESPUESTAS ADMINISTRATIVAS

CREATE TABLE respuestas (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    presupuesto_id INTEGER NOT NULL REFERENCES presupuestos(id),
    admin_id INTEGER NOT NULL REFERENCES usuarios(id),
    mensaje TEXT NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- NOTIFICACIONES

CREATE TABLE notificaciones (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    presupuesto_id INTEGER REFERENCES presupuestos(id),
    titulo VARCHAR(150) NOT NULL,
    mensaje TEXT NOT NULL,
    leida BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- INDICES

CREATE INDEX productos_categoria_idx
    ON productos(categoria_id);

CREATE INDEX productos_marca_idx
    ON productos(marca_id);

CREATE INDEX compatibilidades_vehiculo_idx
    ON compatibilidades(vehiculo_id);

CREATE INDEX presupuestos_usuario_idx
    ON presupuestos(usuario_id);

CREATE INDEX presupuestos_estado_idx
    ON presupuestos(estado_id);

CREATE INDEX presupuestos_fecha_idx
    ON presupuestos(creado_en DESC);

CREATE INDEX detalles_producto_idx
    ON presupuesto_detalles(producto_id);

CREATE INDEX historial_presupuesto_idx
    ON historial_estados(presupuesto_id);

CREATE INDEX respuestas_presupuesto_idx
    ON respuestas(presupuesto_id);

CREATE INDEX notificaciones_pendientes_idx
    ON notificaciones(usuario_id, creado_en DESC)
    WHERE leida = FALSE;

COMMIT;