-- The field team of an annual cut block (AAC) is held by the AAC itself: the « chantier », a second
-- object repeating the AAC, is removed. Its team moves to the AAC and its scans are kept
-- (tree_scans.project_id becomes NULL; the tree and the position tell the AAC).
CREATE TABLE IF NOT EXISTS aac_agents (
    aac_id      INTEGER NOT NULL REFERENCES annual_cut_blocks(id) ON DELETE CASCADE,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (aac_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_aac_agents_user ON aac_agents (user_id);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_name = 'projects' AND column_name = 'aac_id') THEN
        INSERT INTO aac_agents (aac_id, user_id, assigned_by, assigned_at)
        SELECT p.aac_id, pp.user_id, min(p.created_by), min(pp.joined_at)
        FROM projects p
        JOIN project_participants pp ON pp.project_id = p.id AND pp.status IN ('active', 'invited')
        JOIN users a ON a.id = pp.user_id AND a.role = 'operator'
        JOIN annual_cut_blocks b ON b.id = p.aac_id
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id AND t.holder_org_id = a.organization_id
        WHERE p.kind = 'chantier'
        GROUP BY p.aac_id, pp.user_id
        ON CONFLICT DO NOTHING;
        DELETE FROM projects WHERE kind = 'chantier';
    END IF;
END $$;

ALTER TABLE projects DROP COLUMN IF EXISTS aac_id;
ALTER TABLE projects DROP COLUMN IF EXISTS kind;
