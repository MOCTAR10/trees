-- =====================================================================
-- Conventions, attestation and annual permit rest on an uploaded document.
--
-- The application issues nothing: a convention is recorded when the Ministry
-- verifies the document the company uploaded (`document_id`), never typed in.
-- A convention resting on a document is not a second piece of the same act.
--
-- Additive, idempotent: safe to re-run against a live volume.
-- =====================================================================
ALTER TABLE title_conventions
    ADD COLUMN IF NOT EXISTS document_id INTEGER REFERENCES legal_documents(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS attestation_document_id INTEGER REFERENCES legal_documents(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_conventions_document ON title_conventions (document_id);

CREATE OR REPLACE VIEW v_compliance_piece AS
SELECT CASE WHEN d.doc_type = 'convention_provisoire' THEN 'cpaet' ELSE d.doc_type END AS code,
       'document'::text AS record_type, d.id AS record_id, d.reference,
       CASE WHEN d.status = 'valide' AND d.expires_at < CURRENT_DATE THEN 'expire' ELSE d.status END AS status,
       x.org_id, x.title_id,
       CASE WHEN d.scope_type = 'ufa' THEN d.scope_id ELSE b.ufa_id END AS ufa_id,
       b.id AS aac_id
FROM legal_documents d
JOIN v_document_owner x ON x.document_id = d.id
LEFT JOIN annual_cut_blocks b ON d.scope_type = 'aac' AND b.id = d.scope_id
WHERE d.status <> 'manquant'
UNION ALL
SELECT 'plan_annuel_operation', 'pao', b.id, b.pao_reference,
       CASE WHEN b.status IN ('autorise', 'ouvert', 'ferme') THEN 'valide' ELSE 'soumis' END,
       t.holder_org_id, t.id, u.id, b.id
FROM annual_cut_blocks b
JOIN management_units u ON u.id = b.ufa_id JOIN forest_titles t ON t.id = u.title_id
WHERE b.pao_submitted_at IS NOT NULL AND b.status <> 'prepare'
UNION ALL
SELECT CASE a.authorization_type WHEN 'certificat_assiette' THEN 'certificat_annuel_assiette_coupe'
                                 WHEN 'cae' THEN 'certificat_annuel_exploitation_cae'
                                 ELSE a.authorization_type END,
       'authorization', a.id, a.reference,
       CASE WHEN a.status = 'delivre' AND a.valid_to < CURRENT_DATE THEN 'expire'
            WHEN a.status = 'delivre' THEN 'valide' ELSE a.status END,
       t.holder_org_id, t.id, u.id, b.id
FROM aac_authorizations a JOIN annual_cut_blocks b ON b.id = a.aac_id
JOIN management_units u ON u.id = b.ufa_id JOIN forest_titles t ON t.id = u.title_id
UNION ALL
SELECT CASE s.study_type WHEN 'eie' THEN 'etude_impact_environnemental' ELSE 'plan_protection_faune' END,
       'study', s.id, s.reference,
       CASE WHEN s.status = 'valide' AND s.valid_to < CURRENT_DATE THEN 'expire' ELSE s.status END,
       t.holder_org_id, t.id, NULL, NULL
FROM environmental_studies s JOIN forest_titles t ON t.id = s.title_id
UNION ALL
SELECT CASE WHEN c.convention_type = 'definitive'
                 THEN CASE WHEN t.title_type = 'FC' THEN 'convention_gestion_fc' ELSE 'convention_definitive' END
            WHEN t.title_type = 'FC' THEN 'convention_provisoire_gestion_fc' ELSE 'cpaet' END,
       'convention', c.id, c.reference,
       CASE WHEN c.status = 'active' AND c.end_date < CURRENT_DATE THEN 'expire'
            WHEN c.status = 'active' THEN 'valide' WHEN c.status = 'expiree' THEN 'expire'
            ELSE 'rejete' END,
       t.holder_org_id, t.id, NULL, NULL
FROM title_conventions c JOIN forest_titles t ON t.id = c.title_id
WHERE c.document_id IS NULL;
