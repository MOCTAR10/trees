-- =====================================================================
-- Cooperatives leave the application (decision of 25 Dec 2026): no forestry
-- text names them (loi 016/01, arrêtés 018/2013 and 0004/2020); a community
-- forest is run by the community's own legal entity, profile foret_communautaire.
-- The tables of slices 2, 25 and 33 are kept, unused: nothing recorded is lost.
-- Idempotent.
-- =====================================================================

UPDATE users SET is_active = FALSE WHERE role = 'cooperative' AND is_active;
UPDATE organizations SET is_active = FALSE WHERE org_type = 'cooperative' AND is_active;

-- A lot reserved for a cooperative and never collected is available again.
UPDATE tree_scans_and_residues
SET status = 'available', assigned_community_cooperative_id = NULL
WHERE status = 'allocated';

UPDATE organizations SET profile_code = NULL WHERE profile_code = 'cooperative_forestiere';
DELETE FROM org_profiles WHERE code = 'cooperative_forestiere';

-- Placeholders of the checklist (nothing was ever filed), then the types no document uses.
DELETE FROM legal_documents
WHERE status = 'manquant'
  AND doc_type IN ('statuts_cooperative', 'immatriculation_rscoop',
                   'registre_membres_cooperative', 'pv_ag_constitutive')
  AND NOT EXISTS (SELECT 1 FROM proof_files f
                  WHERE f.record_type = 'document' AND f.record_id = legal_documents.id);
DELETE FROM document_types t
WHERE t.code IN ('statuts_cooperative', 'immatriculation_rscoop',
                 'registre_membres_cooperative', 'pv_ag_constitutive')
  AND NOT EXISTS (SELECT 1 FROM legal_documents l WHERE l.doc_type = t.code);
