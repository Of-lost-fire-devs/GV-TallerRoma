BEGIN;
DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;
ALTER TABLE caja_retiros
    ADD COLUMN IF NOT EXISTS anulado_en TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS anulado_por INTEGER REFERENCES usuarios(id),
    ADD COLUMN IF NOT EXISTS motivo_anulacion VARCHAR(250);
COMMIT;
