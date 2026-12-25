-- =====================================================================
-- Certificate of conformity of a PPF / EIE study, rested on an uploaded document.
--
-- The application issues nothing: the certificate is recorded on the study when
-- the Ministry verifies the document the company uploaded, never typed in.
-- `legal_ref` repeats the text of the study; the article creating the
-- certificate itself is still to be confirmed by the Ministry.
--
-- Additive, idempotent: safe to re-run against a live volume.
-- =====================================================================
INSERT INTO document_types (code, label, scope_type, authority, legal_ref) VALUES
    ('certificat_conformite_ppf', 'Certificat de conformité du Plan de Protection de la Faune (PPF)',
     'title', 'DGFAP', 'Loi 016/01'),
    ('certificat_conformite_eie', 'Certificat de conformité de l''Étude d''Impact Environnemental (EIE)',
     'title', 'DGE', 'Loi 007/2014')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE environmental_studies
    ADD COLUMN IF NOT EXISTS certificate_document_id INTEGER REFERENCES legal_documents(id) ON DELETE SET NULL;
