-- No text asks for a « déclaration d'abattage » (loi 016/01, décret 689/2004, arrêté 001/2023).
-- The right to fell comes from the authorization of the annual cut block (art. 14, 121, 124)
-- and the trees from its inventory (art. 60, 62, 122): « déclaré » and « vérifié » disappear.
-- felling_declarations and declaration_lines are kept, unused.
UPDATE tree_registry r SET aac_id = d.aac_id, title_id = COALESCE(r.title_id, d.title_id)
  FROM declaration_lines l JOIN felling_declarations d ON d.id = l.declaration_id
 WHERE l.tree_code = r.tree_code AND r.aac_id IS NULL AND d.aac_id IS NOT NULL;
UPDATE tree_registry SET status = 'inventorie' WHERE status IN ('declare', 'autorise');
ALTER TABLE tree_registry DROP CONSTRAINT IF EXISTS tree_registry_status_check;
ALTER TABLE tree_registry ADD CONSTRAINT tree_registry_status_check
    CHECK (status IN ('inventorie', 'abattu', 'transporte', 'receptionne', 'transforme'));

-- The carnet d'abattage (art. 49) is kept per annual cut block (décret 689/2004 art. 63).
ALTER TABLE proof_files DROP CONSTRAINT IF EXISTS proof_files_record_type_check;
UPDATE proof_files f SET record_type = 'aac_felling_log', record_id = d.aac_id
  FROM felling_declarations d
 WHERE f.record_type = 'felling_log' AND d.id = f.record_id AND d.aac_id IS NOT NULL;
UPDATE proof_files f SET superseded_at = now()
 WHERE f.record_type = 'aac_felling_log' AND f.superseded_at IS NULL
   AND EXISTS (SELECT 1 FROM proof_files n WHERE n.record_type = f.record_type
                AND n.record_id = f.record_id AND n.superseded_at IS NULL AND n.id > f.id);
ALTER TABLE proof_files ADD CONSTRAINT proof_files_record_type_check
    CHECK (record_type IN ('document', 'authorization', 'pao', 'study', 'certification',
                           'title', 'felling_log', 'aac_felling_log'));
