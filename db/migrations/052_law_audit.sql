-- Corrections of docs/AUDIT_LOIS_MENU_MINISTERE.md: rules read again in the texts.

-- A13. A refused PAO keeps its reason and the company receives it (loi 016/01 art. 52).
ALTER TABLE annual_cut_blocks ADD COLUMN IF NOT EXISTS pao_decision TEXT
    CHECK (pao_decision IN ('autorise', 'rejete'));
ALTER TABLE annual_cut_blocks ADD COLUMN IF NOT EXISTS pao_motif TEXT;
ALTER TABLE annual_cut_blocks ADD COLUMN IF NOT EXISTS pao_decided_at TIMESTAMPTZ;
ALTER TABLE annual_cut_blocks ADD COLUMN IF NOT EXISTS pao_decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- A12. issued_at is the date written on the authorization; the verification has its own date.
ALTER TABLE aac_authorizations ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE aac_authorizations ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
UPDATE aac_authorizations SET verified_at = COALESCE(issued_at::timestamptz, created_at), verified_by = issued_by,
       issued_at = NULL, issued_by = NULL
 WHERE status = 'delivre' AND verified_at IS NULL AND issued_by IS NOT NULL;

-- A12. Dates made up on the day of the click, never read on a document.
UPDATE forest_titles SET exploration_start = NULL, exploration_end = NULL
 WHERE exploration_end = exploration_start + 365;
UPDATE forest_titles SET cpaet_start = NULL, cpaet_end = NULL WHERE cpaet_end = cpaet_start + 1080;
UPDATE forest_titles SET pa_approved_at = NULL WHERE pa_approved_at = decided_at::date;

-- A4. Ozigo is Dacryodes buettneri (arrêté 117/2004 art. 3).
UPDATE ufa_dme d SET species_scientific_name = 'Dacryodes buettneri'
 WHERE species_scientific_name = 'Dacryodes glaucescens' AND NOT EXISTS (
       SELECT 1 FROM ufa_dme x WHERE x.ufa_id = d.ufa_id AND x.species_scientific_name = 'Dacryodes buettneri');
UPDATE tree_registry SET species_scientific_name = 'Dacryodes buettneri'
 WHERE species_scientific_name = 'Dacryodes glaucescens';

-- B5. The annual statement is drawn up per AAC, with the total cut so far (décret 689/2004 art. 63).
ALTER TABLE statement_filings ADD COLUMN IF NOT EXISTS details JSONB;

-- B7. A specification goes with any sale of logs (art. 138): the export is stated, never assumed.
ALTER TABLE transport_documents ADD COLUMN IF NOT EXISTS is_export BOOLEAN NOT NULL DEFAULT FALSE;

-- B6. Documents named by the law and missing from the list.
INSERT INTO document_types (code, label, scope_type, authority, legal_ref) VALUES
    ('enregistrement_marteau', 'Enregistrement du marteau forestier', 'company', 'Greffe du Tribunal',
     'Loi 016/01 art. 127'),
    ('contrat_transfert', 'Contrat de transfert ou de regroupement de permis', 'title', 'DGF',
     'Loi 016/01 art. 150 à 153'),
    ('contrat_approvisionnement_fc', 'Contrat d''approvisionnement avec une société de transformation locale', 'title',
     'Communauté / société de transformation', 'Loi 016/01 art. 158')
ON CONFLICT (code) DO NOTHING;
INSERT INTO document_links (doc_type, requires, legal_ref, title_types, optional) VALUES
    ('contrat_approvisionnement_fc', 'plan_simple_gestion', 'Loi 016/01 art. 158', ARRAY['FC'], FALSE)
ON CONFLICT (doc_type, requires) DO NOTHING;

-- C6. « Décret FC 2004/2013 » does not exist.
UPDATE document_types SET legal_ref = 'Décret 1028/2004 · Arrêté 018/2013' WHERE legal_ref = 'Décret FC 2004/2013';
UPDATE document_links SET legal_ref = 'Décret 1028/2004 · Arrêté 018/2013' WHERE legal_ref = 'Décret FC 2004/2013';
