-- Optional photo of the trunk and its number, taken live when the agent announces the cut.
-- record_id = custody_events.id (event « avant_coupe »); one photo per event, never replaced.
ALTER TABLE proof_files DROP CONSTRAINT IF EXISTS proof_files_record_type_check;
ALTER TABLE proof_files ADD CONSTRAINT proof_files_record_type_check
    CHECK (record_type IN ('document', 'authorization', 'pao', 'study', 'certification',
                           'title', 'felling_log', 'aac_felling_log', 'tree_photo'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_proof_files_tree_photo
    ON proof_files (record_id) WHERE record_type = 'tree_photo';
