SET client_encoding = 'UTF8';

BEGIN;

DO $$
BEGIN
    IF current_database() <> 'taller_roma'
        OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;

INSERT INTO estados_presupuesto (codigo, nombre)
VALUES
    ('pendiente', 'Pendiente'),
    ('en_revision', 'En revisión'),
    ('respondido', 'Respondido'),
    ('listo', 'Listo'),
    ('finalizado', 'Finalizado'),
    ('cancelado', 'Cancelado')
ON CONFLICT (codigo)
DO UPDATE SET nombre = EXCLUDED.nombre;

COMMIT;