-- Slice Tour de conformité (Step 3): a proof the Ministry asks to complete,
-- distinct from a definitive rejection. Additive: widen the status CHECK.
DO $$
BEGIN
    ALTER TABLE legal_documents DROP CONSTRAINT IF EXISTS legal_documents_status_check;
    ALTER TABLE legal_documents
        ADD CONSTRAINT legal_documents_status_check
        CHECK (status IN ('manquant', 'soumis', 'valide', 'rejete', 'expire', 'complement'));
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
