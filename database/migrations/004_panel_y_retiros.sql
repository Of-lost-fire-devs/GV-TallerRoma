BEGIN;

DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;

ALTER TABLE ordenes_trabajo ADD COLUMN IF NOT EXISTS recibido_en TIMESTAMPTZ;
ALTER TABLE ordenes_trabajo ADD COLUMN IF NOT EXISTS recibido_por INTEGER REFERENCES usuarios(id);

CREATE TABLE IF NOT EXISTS caja_retiros (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    monto NUMERIC(12,2) NOT NULL CHECK (monto > 0),
    concepto VARCHAR(150) NOT NULL CHECK (LENGTH(BTRIM(concepto)) > 0),
    operacion_id UUID NOT NULL UNIQUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS caja_retiros_fecha_idx ON caja_retiros(creado_en DESC);
CREATE INDEX IF NOT EXISTS asistencias_fecha_idx ON asistencias(creado_en DESC);
CREATE INDEX IF NOT EXISTS pagos_fecha_activos_idx ON pagos(creado_en DESC) WHERE anulado_en IS NULL;
COMMIT;
