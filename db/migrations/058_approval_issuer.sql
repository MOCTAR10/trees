-- 058: the professional approval is delivered by the Minister (décret 0278/PR/MEF of 2011 art. 3),
-- on the opinion of the service in charge (art. 5).
UPDATE document_types SET authority = 'Ministre des Eaux et Forêts (DGF)'
 WHERE code = 'agrement_exploitation';
UPDATE document_types SET authority = 'Ministre des Eaux et Forêts (DGICBVPF)'
 WHERE code IN ('agrement_transformation', 'agrement_vente');
