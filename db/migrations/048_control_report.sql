-- The report of a field control is written and signed outside the application (art. 264):
-- the Ministry only attaches it. record_id = field_controls.id.
ALTER TABLE proof_files DROP CONSTRAINT IF EXISTS proof_files_record_type_check;
ALTER TABLE proof_files ADD CONSTRAINT proof_files_record_type_check
    CHECK (record_type IN ('document', 'authorization', 'pao', 'study', 'certification',
                           'title', 'felling_log', 'aac_felling_log', 'tree_photo', 'control'));
