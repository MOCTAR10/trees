-- The application generates no document and no tax: a payment counts once the Ministry
-- has verified the receipt the company attached; same rule for a community agreement (art. 251).
ALTER TABLE tax_receipts ADD COLUMN IF NOT EXISTS due_id INTEGER REFERENCES tax_dues(id) ON DELETE SET NULL;
ALTER TABLE tax_receipts ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE tax_receipts ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE tax_receipts ADD COLUMN IF NOT EXISTS decision_motif TEXT;
ALTER TABLE tax_receipts DROP CONSTRAINT IF EXISTS tax_receipts_status_check;
ALTER TABLE tax_receipts ADD CONSTRAINT tax_receipts_status_check
    CHECK (status IN ('du', 'en_retard', 'a_verifier', 'paye', 'non_conforme'));
ALTER TABLE tax_receipts ALTER COLUMN status SET DEFAULT 'a_verifier';
UPDATE tax_receipts r SET due_id = d.id FROM tax_dues d WHERE d.receipt_id = r.id AND r.due_id IS NULL;
UPDATE tax_receipts SET status = 'a_verifier' WHERE status = 'paye' AND verified_at IS NULL;

ALTER TABLE community_agreements ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE community_agreements ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE community_agreements ADD COLUMN IF NOT EXISTS decision_motif TEXT;
ALTER TABLE community_agreements ALTER COLUMN fdl_rate_fcfa_m3 DROP DEFAULT;
ALTER TABLE community_agreements ALTER COLUMN fdl_rate_fcfa_m3 DROP NOT NULL;
ALTER TABLE community_agreements DROP CONSTRAINT IF EXISTS community_agreements_status_check;
ALTER TABLE community_agreements ADD CONSTRAINT community_agreements_status_check
    CHECK (status IN ('soumis', 'actif', 'rejete', 'suspendu', 'clos'));
ALTER TABLE community_agreements ALTER COLUMN status SET DEFAULT 'soumis';
UPDATE community_agreements SET status = 'soumis' WHERE status = 'actif' AND verified_at IS NULL;

ALTER TABLE proof_files DROP CONSTRAINT IF EXISTS proof_files_record_type_check;
ALTER TABLE proof_files ADD CONSTRAINT proof_files_record_type_check
    CHECK (record_type IN ('document', 'authorization', 'pao', 'study', 'certification', 'title',
                           'felling_log', 'aac_felling_log', 'tree_photo', 'control',
                           'tax_receipt', 'agreement'));
