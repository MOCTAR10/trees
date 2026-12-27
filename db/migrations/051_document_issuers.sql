-- Loi 016/01 art. 135: the holder of the title draws up the transport sheet, no administration does.
UPDATE document_types SET authority = 'Exploitant (titulaire du titre)' WHERE code = 'bordereau_roulage';
-- Art. 108 says nothing of this attestation and no other article was found.
UPDATE document_types SET legal_ref = 'Texte à confirmer par le Ministère' WHERE code = 'attestation_conformite';
