-- Real time of a scan on the phone: made without network it reaches the server later, sometimes
-- after the cut it checked. NULL for older scans, whose time of arrival is used.
ALTER TABLE tree_scans ADD COLUMN IF NOT EXISTS scanned_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_tree_scans_tree ON tree_scans (tree_code) WHERE tree_code IS NOT NULL;
-- Demonstration scans were written after the fellings they were meant to check.
UPDATE tree_scans SET scanned_at = created_at - interval '1 day'
    WHERE age_model_used = 'pilote' AND tree_code IS NOT NULL AND scanned_at IS NULL;
