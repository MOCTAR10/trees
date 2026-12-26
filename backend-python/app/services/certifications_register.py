"""Third-party certificates as the Ministry reads them: the register entry and the result of one verification.

The certification body delivers, suspends or withdraws a certificate outside the
application; the Ministry verifies the uploaded document and records its state.
"""

from app.services import authorities, db

AUTHORITY = "DGF"

#: An active certificate whose validity has lapsed is read as expired; the stored row is unchanged.
STATUS_SQL = (
    "CASE WHEN c.status = 'actif' AND c.valid_to IS NOT NULL"
    " AND c.valid_to < CURRENT_DATE THEN 'expire' ELSE c.status END"
)

SELECT = (
    "SELECT c.id, c.org_id, c.title_id, c.scheme, c.cert_type, c.certificate_ref,"
    " c.surface_ha, c.valid_from, c.valid_to, c.declared_by, c.verified_by,"
    " c.verified_at, c.decision_motif, c.created_at,"
    f" {STATUS_SQL} AS status,"
    " o.name AS org_name, t.reference AS title_ref,"
    " t.title_type || ' · ' || coalesce(t.reference, 'n° ' || t.id) AS title_label,"
    " EXISTS (SELECT 1 FROM proof_files f WHERE f.record_type = 'certification'"
    " AND f.record_id = c.id AND f.superseded_at IS NULL) AS has_file"
    " FROM certifications c"
    " LEFT JOIN organizations o ON o.id = c.org_id"
    " LEFT JOIN forest_titles t ON t.id = c.title_id"
)


async def verified(certification_id: int) -> dict | None:
    """A certificate already verified, as an entry of the queue with the result it received."""
    c = await db.fetch_one(
        "SELECT r.*, v.province_code, a.name AS province_name,"
        " coalesce(nullif(trim(concat_ws(' ', w.first_name, w.last_name)), ''),"
        " w.display_name) AS verified_by_name"
        f" FROM ({SELECT}) r"
        " LEFT JOIN v_title_province v ON v.title_id = r.title_id"
        " LEFT JOIN admin_areas a ON a.code = v.province_code"
        " LEFT JOIN users w ON w.id = r.verified_by"
        " WHERE r.status <> 'soumis' AND r.id = $1",
        certification_id,
    )
    if c is None:
        return None
    return {
        **{k: c[k] for k in ("id", "org_name", "created_at", "title_id")},
        **{k: c[k] for k in ("province_code", "province_name")},
        **authorities.competence(AUTHORITY),
        "type": "certifications",
        "label": " · ".join(p for p in (c["scheme"], c["certificate_ref"]) if p),
        "authority": AUTHORITY,
        "result": {
            "status": c["status"],
            "finished": False,
            "motif": c["decision_motif"],
            "verified_at": c["verified_at"],
            "verified_by": c["verified_by_name"],
        },
    }
