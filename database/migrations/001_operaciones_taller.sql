BEGIN;
DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;
ALTER TABLE pagos
    ADD COLUMN IF NOT EXISTS operacion_id UUID,
    ADD COLUMN IF NOT EXISTS anulado_en TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS anulado_por INTEGER REFERENCES usuarios(id),
    ADD COLUMN IF NOT EXISTS motivo_anulacion VARCHAR(250);
CREATE UNIQUE INDEX IF NOT EXISTS pagos_operacion_idx ON pagos(operacion_id);
COMMIT;
