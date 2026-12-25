-- Compliance control tower: the document itself, attached to the record it proves.
-- Companies upload what the administrations delivered; the Ministry opens and verifies it.
CREATE TABLE IF NOT EXISTS proof_files (
    id            SERIAL PRIMARY KEY,
    record_type   TEXT NOT NULL CHECK (record_type IN
                      ('document', 'authorization', 'pao', 'study', 'certification', 'title')),
    record_id     INTEGER NOT NULL,
    org_id        INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
    file_name     TEXT NOT NULL,
    mime_type     TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
    size_bytes    INTEGER NOT NULL,
    sha256        TEXT NOT NULL,
    content       BYTEA NOT NULL,
    uploaded_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    superseded_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_proof_files_record ON proof_files (record_type, record_id);
CREATE INDEX IF NOT EXISTS idx_proof_files_org ON proof_files (org_id);

-- One definition of who a legal document belongs to, whatever it is filed on.
CREATE OR REPLACE VIEW v_document_owner AS
SELECT ld.id AS document_id,
       t.id AS title_id,
       CASE WHEN ld.scope_type IN ('company', 'product', 'social') THEN ld.scope_id
            ELSE t.holder_org_id END AS org_id
FROM legal_documents ld
LEFT JOIN annual_cut_blocks b ON ld.scope_type = 'aac' AND b.id = ld.scope_id
LEFT JOIN management_units u
       ON u.id = CASE WHEN ld.scope_type = 'ufa' THEN ld.scope_id ELSE b.ufa_id END
LEFT JOIN forest_titles t
       ON t.id = CASE WHEN ld.scope_type = 'title' THEN ld.scope_id ELSE u.title_id END;
