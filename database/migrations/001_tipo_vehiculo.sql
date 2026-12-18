BEGIN;

ALTER TABLE vehiculos
ADD COLUMN IF NOT EXISTS tipo VARCHAR(30)
CHECK (
    tipo IN (
        'auto',
        'moto',
        'camioneta',
        'camion',
        'utilitario',
        'otro'
    )
);

CREATE INDEX IF NOT EXISTS idx_vehiculos_tipo
ON vehiculos(tipo);

COMMIT;