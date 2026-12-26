-- Our side of the SNTBG gateway (arrêté 001/2023 art. 9 and 10): what is ready to send,
-- what was sent, what was received. One line per record and direction.
CREATE TABLE IF NOT EXISTS sntbg_exchanges (
    id          SERIAL PRIMARY KEY,
    direction   TEXT NOT NULL CHECK (direction IN ('sortant', 'entrant')),
    module      TEXT NOT NULL CHECK (module IN ('inventaire', 'abattage', 'carnet_chantier',
                    'transformation', 'transport', 'stocks', 'colisage', 'empotage', 'controle')),
    record_key  TEXT NOT NULL,
    payload     JSONB NOT NULL,
    fingerprint TEXT NOT NULL,
    status      TEXT NOT NULL CHECK (status IN
                    ('pret', 'connu', 'envoye', 'refuse', 'recu', 'rapproche', 'ecart', 'inconnu')),
    simulated   BOOLEAN NOT NULL DEFAULT FALSE,
    sntbg_ref   TEXT,
    message     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (direction, module, record_key)
);
CREATE INDEX IF NOT EXISTS idx_sntbg_exchanges_module ON sntbg_exchanges (module, direction, status);
