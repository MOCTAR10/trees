-- Documents that rest on other documents, each link with the text that creates it.
-- Sources: loi 016/01 as amended (ord. 6/2002, 11/2008, 8/2010, loi organique 039/2023),
-- décret 689/2004, arrêtés 018/2013 and 0004/2020 (community forests).

INSERT INTO document_types (code, label, scope_type, authority, validity_months, default_blocking, legal_ref)
VALUES ('convention_provisoire_gestion_fc', 'Convention provisoire de gestion (forêt communautaire)',
        'title', 'MEFME / DGF', 12, FALSE, 'Arrêté 0004/2020 art. 15')
ON CONFLICT (code) DO NOTHING;

UPDATE document_types d SET legal_ref = v.ref
FROM (VALUES
    ('autorisation_exploration', 'Loi 016/01 art. 106 et 107'),
    ('convention_provisoire', 'Loi 016/01 art. 108 et 109'),
    ('cpaet', 'Loi 016/01 art. 108 et 109'),
    ('plan_amenagement', 'Loi 016/01 art. 20 à 23'),
    ('plan_annuel_operation', 'Loi 016/01 art. 45 et 121'),
    ('certificat_conformite_pi', 'Loi 016/01 art. 23 et 226'),
    ('specification', 'Loi 016/01 art. 138 et 234'),
    ('convention_gestion_fc', 'Arrêté 0004/2020 art. 22 et 23'),
    ('plan_simple_gestion', 'Loi 016/01 art. 158 · Arrêté 0004/2020 art. 18'),
    ('pv_materialisation_limites', 'Arrêté 0004/2020 art. 16'),
    ('certificat_annuel_exploitation_cae', 'Loi 016/01 art. 158 — à valider par le métier')
) AS v(code, ref)
WHERE d.code = v.code AND d.legal_ref IS DISTINCT FROM v.ref;

CREATE TABLE IF NOT EXISTS document_links (
    doc_type    TEXT NOT NULL REFERENCES document_types(code) ON DELETE CASCADE,
    requires    TEXT NOT NULL REFERENCES document_types(code) ON DELETE CASCADE,
    legal_ref   TEXT NOT NULL,
    title_types TEXT[],
    optional    BOOLEAN NOT NULL DEFAULT FALSE,
    expired_ok  BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (doc_type, requires),
    CHECK (doc_type <> requires)
);

INSERT INTO document_links (doc_type, requires, legal_ref, title_types, optional) VALUES
    ('cpaet', 'autorisation_exploration', 'Loi 016/01 art. 106 (dispense en cas d''adjudication)', NULL, TRUE),
    ('plan_amenagement', 'cpaet', 'Loi 016/01 art. 23 et 109', NULL, FALSE),
    ('plan_amenagement', 'certificat_conformite_pi', 'Loi 016/01 art. 23', NULL, FALSE),
    ('convention_definitive', 'plan_amenagement', 'Loi 016/01 art. 110', NULL, FALSE),
    ('convention_definitive', 'certificat_conformite_pi', 'Loi 016/01 art. 110', NULL, FALSE),
    ('certificat_conformite_pi', 'agrement_transformation', 'Loi 016/01 art. 226', NULL, FALSE),
    ('certificat_conformite_pi', 'etude_impact_environnemental', 'Loi 016/01 art. 226', NULL, FALSE),
    ('plan_gestion', 'plan_amenagement', 'Loi 016/01 art. 28', NULL, FALSE),
    ('plan_annuel_operation', 'plan_gestion', 'Loi 016/01 art. 45', '{CFAD,PFA}', FALSE),
    ('permis_annuel_operations', 'plan_annuel_operation', 'Loi 016/01 art. 121', NULL, FALSE),
    ('permis_annuel_operations', 'plan_amenagement', 'Loi 016/01 art. 124', '{CFAD,PFA}', FALSE),
    ('certificat_annuel_assiette_coupe', 'plan_annuel_operation', 'Loi 016/01 art. 121', NULL, FALSE),
    ('certificat_annuel_assiette_coupe', 'cpaet', 'Décret 689/2004 art. 28', NULL, FALSE),
    ('pv_cgsp', 'cahier_charges_contractuelles_ccc', 'Loi 016/01 art. 251', NULL, FALSE),
    ('bordereau_roulage', 'carnet_chantier_df10', 'Loi 016/01 art. 131', NULL, FALSE),
    ('specification', 'quittance_taxe_superficie', 'Loi 016/01 art. 234', NULL, FALSE),
    ('plan_simple_gestion', 'convention_provisoire_gestion_fc', 'Arrêté 0004/2020 art. 9 et 15', NULL, FALSE),
    ('plan_simple_gestion', 'pv_materialisation_limites', 'Arrêté 0004/2020 art. 9 et 16', NULL, FALSE),
    ('convention_gestion_fc', 'plan_simple_gestion', 'Arrêté 0004/2020 art. 9', NULL, FALSE),
    ('certificat_annuel_exploitation_cae', 'plan_simple_gestion', 'Loi 016/01 art. 158', NULL, FALSE),
    ('certificat_annuel_exploitation_cae', 'convention_gestion_fc', 'Arrêté 0004/2020 art. 2', NULL, FALSE)
ON CONFLICT (doc_type, requires) DO UPDATE
    SET legal_ref = EXCLUDED.legal_ref, title_types = EXCLUDED.title_types, optional = EXCLUDED.optional;

-- A provisional step ends when the next one is approved: its expiry is then normal.
ALTER TABLE document_links ADD COLUMN IF NOT EXISTS expired_ok BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE document_links SET expired_ok = TRUE
WHERE (doc_type, requires) IN (('cpaet', 'autorisation_exploration'), ('plan_amenagement', 'cpaet'),
                               ('plan_simple_gestion', 'convention_provisoire_gestion_fc'));

-- Every compliance piece under its document type, whichever table holds it.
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
FROM title_conventions c JOIN forest_titles t ON t.id = c.title_id;
