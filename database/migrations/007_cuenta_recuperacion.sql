BEGIN;
DO $$
BEGIN
    IF current_database() <> 'taller_roma' OR current_user <> 'taller_roma_app' THEN
        RAISE EXCEPTION 'Base de datos o usuario no autorizado';
    END IF;
END $$;

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS email_verificado_en TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS codigos_cuenta (
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL CHECK (tipo IN ('correo','clave')),
    solicitud UUID NOT NULL UNIQUE,
    correo VARCHAR(254) NOT NULL,
    firma CHAR(64) NOT NULL,
    version INTEGER NOT NULL,
    intentos SMALLINT NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 5),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    vence_en TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes'),
    PRIMARY KEY (usuario_id, tipo)
);
COMMIT;
