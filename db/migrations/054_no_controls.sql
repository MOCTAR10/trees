-- Field controls leave the application (28 Dec 2026): the practice of the Ministry is unknown and the
-- SNTBG has its own module "Contrôle". The recorded ones go; the two tables stay, unused.
DELETE FROM proof_files WHERE record_type = 'control';
DELETE FROM anomaly_reviews WHERE anomaly_type IN ('controle_non_conforme', 'suite_controle_en_retard');
DELETE FROM control_followups;
DELETE FROM field_controls;
