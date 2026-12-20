BEGIN;

DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;

ALTER TABLE presupuestos
    ADD COLUMN IF NOT EXISTS visto_en TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS visto_por INTEGER REFERENCES usuarios(id);

ALTER TABLE respuestas
    ADD COLUMN IF NOT EXISTS decision VARCHAR(12) CHECK (decision IN ('aceptado', 'rechazado'));

COMMIT;
