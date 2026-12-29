-- Required pieces of an organisation, wherever each one was filed (28 Dec 2026).
-- A community files its plan and its agreement on the title, its CAE on the AAC, and a tax
-- receipt may be filed in « Taxes »: reading only the organisation's own documents
-- reported them missing.
CREATE OR REPLACE VIEW v_required_piece AS
WITH held AS (
    SELECT org_id, code, record_type, record_id, status::text AS status
    FROM v_compliance_piece
    UNION ALL
    SELECT r.org_id,
           CASE r.tax_type WHEN 'superficie' THEN 'quittance_taxe_superficie'
                           ELSE 'quittance_redevance_surveillance' END,
           'tax_receipt', r.id,
           CASE WHEN r.status = 'paye' AND r.paid_at IS NOT NULL AND dt.validity_months IS NOT NULL
                     AND r.paid_at + make_interval(months => dt.validity_months) < CURRENT_DATE THEN 'expire'
                WHEN r.status = 'paye' THEN 'valide'
                WHEN r.status = 'non_conforme' THEN 'rejete'
                ELSE 'soumis' END
    FROM tax_receipts r
    LEFT JOIN document_types dt
           ON dt.code = CASE r.tax_type WHEN 'superficie' THEN 'quittance_taxe_superficie'
                                        ELSE 'quittance_redevance_surveillance' END
    WHERE r.tax_type IN ('superficie', 'surveillance')
      AND r.status IN ('paye', 'non_conforme', 'a_verifier')
)
SELECT o.id AS org_id, q.code, q.position::int AS position, dt.label, dt.scope_type,
       COALESCE(h.status, 'manquant') AS status, h.record_type, h.record_id
FROM organizations o
JOIN org_profiles p ON p.code = o.profile_code
CROSS JOIN LATERAL unnest(p.doc_required) WITH ORDINALITY AS q(code, position)
LEFT JOIN document_types dt ON dt.code = q.code
LEFT JOIN LATERAL (
    SELECT * FROM held x
    WHERE x.org_id = o.id AND x.code = q.code
    ORDER BY array_position(ARRAY['valide', 'soumis', 'complement', 'rejete', 'expire'], x.status),
             (x.record_type = 'document') DESC, x.record_id DESC
    LIMIT 1
) h ON TRUE;
