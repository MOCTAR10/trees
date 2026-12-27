-- Felling followed as it happens: the agent scans the tree before cutting it, then confirms.
-- happened_at = time on the phone (kept when there was no network), created_at = time received;
-- client_key makes a second sending of the same record harmless.
ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS happened_at TIMESTAMPTZ;
ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS client_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_custody_client_key ON custody_events (client_key);
CREATE INDEX IF NOT EXISTS idx_custody_happened
    ON custody_events ((COALESCE(happened_at, created_at)) DESC)
    WHERE event IN ('avant_coupe', 'abattu');
ALTER TABLE custody_events DROP CONSTRAINT IF EXISTS custody_events_event_check;
ALTER TABLE custody_events ADD CONSTRAINT custody_events_event_check
    CHECK (event IN ('avant_coupe', 'abattu', 'transporte', 'receptionne', 'transforme'));
