-- Real documents of a felling, as the texts name them.
-- Before: the authorization to exploit the AAC (loi 016/01 art. 14 and 121), called AME in practice.
-- After: the daily felling book (art. 49), kept in the « Abattage » module of the SNTBG (arrêté 001/2023 art. 6).

ALTER TABLE proof_files DROP CONSTRAINT IF EXISTS proof_files_record_type_check;
ALTER TABLE proof_files ADD CONSTRAINT proof_files_record_type_check CHECK (record_type IN
    ('document', 'authorization', 'pao', 'study', 'certification', 'title', 'felling_log'));

-- Reference or QR content given by the SNTBG for this event (arrêté 001/2023 art. 8).
ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS sntbg_ref TEXT;

UPDATE document_types
   SET label = 'Autorisation de mise en exploitation (AME)', authority = 'Inspection Provinciale'
 WHERE code = 'permis_annuel_operations';

INSERT INTO document_types (code, label, scope_type, authority, legal_ref) VALUES
    ('carnet_abattage', 'Carnet journalier d''abattage', 'aac', 'Exploitant (module Abattage du SNTBG)',
     'Loi 016/01 art. 49 · Arrêté 001/2023 art. 6')
ON CONFLICT (code) DO NOTHING;

INSERT INTO document_links (doc_type, requires, legal_ref, title_types, optional) VALUES
    ('carnet_chantier_df10', 'carnet_abattage', 'Loi 016/01 art. 49', NULL, TRUE)
ON CONFLICT (doc_type, requires) DO NOTHING;

-- The application issues no number: the DF10 belongs to the Inspection Provinciale (loi 016/01
-- art. 132) and the transport slips to the SNTBG (arrêté 001/2023 art. 6). Those it made up go.
UPDATE tree_registry SET df10_entry_no = NULL WHERE df10_entry_no ~ '^(DF10|SUIVI)-\d{4}-\d+$';
UPDATE transport_documents SET reference = NULL WHERE reference ~ '^(BDR|FDR|SPC)-[0-9A-F]{6}$';
UPDATE transport_documents SET qr_payload = NULL
 WHERE qr_payload ~ '^(bordereau_roulage|feuille_route|specification)\|';
UPDATE statement_filings SET reference = NULL WHERE reference ~ '^EA-\d{4}-\d+$';
