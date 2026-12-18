SET client_encoding = 'UTF8';

BEGIN;

INSERT INTO estados_presupuesto (codigo, nombre)
VALUES
    ('pendiente', 'Pendiente'),
    ('en_revision', 'En revisión'),
    ('respondido', 'Respondido'),
    ('listo', 'Listo para retiro o envío'),
    ('finalizado', 'Finalizado'),
    ('cancelado', 'Cancelado')
ON CONFLICT (codigo)
DO UPDATE SET nombre = EXCLUDED.nombre;

COMMIT;