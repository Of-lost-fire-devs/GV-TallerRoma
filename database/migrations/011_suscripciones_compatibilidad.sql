BEGIN;
SELECT pg_advisory_xact_lock(17628, 11);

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

COMMIT;
