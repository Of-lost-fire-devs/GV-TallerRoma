BEGIN;

DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;

ALTER TABLE usuarios
    ADD COLUMN IF NOT EXISTS cliente_id INTEGER REFERENCES clientes(id),
    ADD COLUMN IF NOT EXISTS clave_temporal BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS version_credenciales INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_cliente_rol'
                   AND conrelid = 'usuarios'::regclass) THEN
        ALTER TABLE usuarios ADD CONSTRAINT usuarios_cliente_rol
            CHECK (cliente_id IS NULL OR rol = 'cliente');
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS usuarios_cliente_unico ON usuarios(cliente_id);

ALTER TABLE respuestas ADD COLUMN IF NOT EXISTS visible_cliente BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS notas_cliente_orden (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id INTEGER NOT NULL REFERENCES ordenes_trabajo(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    mensaje VARCHAR(2000) NOT NULL CHECK (length(trim(mensaje)) > 0),
    leida_en TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notas_cliente_orden_idx ON notas_cliente_orden(orden_id, usuario_id, id DESC);
CREATE INDEX IF NOT EXISTS notas_cliente_pendientes_idx ON notas_cliente_orden(id DESC) WHERE leida_en IS NULL;

COMMIT;
