BEGIN;
SELECT pg_advisory_xact_lock(17628, 10);

ALTER TABLE planes
    ADD COLUMN IF NOT EXISTS publicado BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS orden_publico INTEGER NOT NULL DEFAULT 0 CHECK (orden_publico >= 0);

ALTER TABLE suscripciones
    ADD COLUMN IF NOT EXISTS cliente_id INTEGER REFERENCES clientes(id),
    ADD COLUMN IF NOT EXISTS mensual BOOLEAN NOT NULL DEFAULT FALSE,
    ALTER COLUMN vehiculo_cliente_id DROP NOT NULL;

UPDATE suscripciones s SET cliente_id=v.cliente_id
FROM vehiculos_clientes v WHERE v.id=s.vehiculo_cliente_id AND s.cliente_id IS NULL;
-- Los despliegues anteriores aún insertan suscripciones por vehículo.
CREATE OR REPLACE FUNCTION suscripcion_completar_cliente() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.cliente_id IS NULL AND NEW.vehiculo_cliente_id IS NOT NULL THEN
        SELECT cliente_id INTO NEW.cliente_id FROM vehiculos_clientes WHERE id=NEW.vehiculo_cliente_id;
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS suscripcion_completar_cliente ON suscripciones;
CREATE TRIGGER suscripcion_completar_cliente BEFORE INSERT ON suscripciones
FOR EACH ROW EXECUTE FUNCTION suscripcion_completar_cliente();

ALTER TABLE suscripciones ALTER COLUMN cliente_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS suscripciones_cliente_idx ON suscripciones(cliente_id);

ALTER TABLE pagos
    ADD COLUMN IF NOT EXISTS suscripcion_id INTEGER REFERENCES suscripciones(id),
    ADD COLUMN IF NOT EXISTS periodo_desde DATE,
    ADD COLUMN IF NOT EXISTS periodo_hasta DATE;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='pagos'::regclass AND conname='pagos_periodo_suscripcion_chk') THEN
        ALTER TABLE pagos ADD CONSTRAINT pagos_periodo_suscripcion_chk CHECK (
            (suscripcion_id IS NULL AND periodo_desde IS NULL AND periodo_hasta IS NULL)
            OR (suscripcion_id IS NOT NULL AND orden_id IS NULL AND periodo_desde IS NOT NULL
                AND periodo_hasta IS NOT NULL AND periodo_hasta>periodo_desde)
        );
    END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS pagos_suscripcion_periodo_idx
    ON pagos(suscripcion_id,periodo_desde) WHERE suscripcion_id IS NOT NULL AND anulado_en IS NULL;

CREATE OR REPLACE VIEW suscripciones_vigencia AS
SELECT s.*,
    (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS hoy,
    cobro.pagado_hasta,
    CASE WHEN s.mensual THEN COALESCE(cobro.pagado_hasta,s.fecha_inicio) END AS proximo_pago
FROM suscripciones s
LEFT JOIN LATERAL (
    SELECT MAX(p.periodo_hasta) AS pagado_hasta
    FROM pagos p WHERE p.suscripcion_id=s.id AND p.anulado_en IS NULL
) cobro ON s.mensual;

COMMIT;
