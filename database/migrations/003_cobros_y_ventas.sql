BEGIN;

DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;

ALTER TABLE pagos
    ALTER COLUMN orden_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS monto_entregado NUMERIC(12,2)
        CHECK (monto_entregado >= monto),
    ADD COLUMN IF NOT EXISTS tipo_tarjeta VARCHAR(10)
        CHECK (tipo_tarjeta IS NULL OR (metodo = 'tarjeta' AND tipo_tarjeta IN ('debito','credito')));

CREATE TABLE IF NOT EXISTS pago_productos (
    pago_id INTEGER NOT NULL REFERENCES pagos(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    codigo VARCHAR(50) NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_unitario NUMERIC(12,2) NOT NULL CHECK (precio_unitario >= 0),
    PRIMARY KEY (pago_id, producto_id)
);

CREATE INDEX IF NOT EXISTS pagos_creado_en_idx ON pagos(creado_en);
CREATE INDEX IF NOT EXISTS pagos_orden_vigente_idx ON pagos(orden_id) WHERE anulado_en IS NULL;

COMMIT;
