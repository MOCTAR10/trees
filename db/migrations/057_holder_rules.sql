-- 057: who may hold which title, and the text behind the professional approval.
-- PFA and PGG are reserved to nationals (loi 016/01 art. 95, 96 and 99): NULL = not given.
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS is_national BOOLEAN;

-- The approval covers management, felling, processing and trade (décret 0278/PR/MEF art. 2 and 3).
UPDATE document_types
   SET legal_ref = 'Loi 016/01 art. 102 ; décret 0278/PR/MEF du 4 février 2011 art. 2 et 3'
 WHERE code IN ('agrement_exploitation', 'agrement_transformation', 'agrement_vente');
