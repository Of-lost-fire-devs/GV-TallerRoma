BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;

ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS visibilidad VARCHAR(12) NOT NULL DEFAULT 'interna'
    CHECK (visibilidad IN ('interna', 'catalogo', 'destacado'));

COMMIT;
