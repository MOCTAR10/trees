"""Legal documents as the Ministry reads them: the national register of what the companies filed.

A required document never filed is not a document: it stays on the sheet of its
organisation. The page of one document is the decision page (``decisions.py``),
which this module completes once the document was verified.
"""

from app.services import authorities, db, links
from app.services.compliance import DOC_STATUS_SQL

_SELECT = f"""
    SELECT ld.id, ld.scope_type, ld.doc_type, coalesce(dt.label, ld.doc_type) AS label,
           ld.reference, ld.issued_at, ld.expires_at, ld.created_at, ld.verified_at, ld.notes,
           (SELECT {DOC_STATUS_SQL} FROM legal_documents s WHERE s.id = ld.id) AS status,
           coalesce({links.FINISHED_STEP_SQL}, FALSE) AS finished,
           coalesce(ld.authority, dt.authority, 'Selon la pièce') AS authority,
           x.org_id, o.name AS org_name, x.title_id,
           t.title_type || ' · ' || coalesce(t.reference, 'n° ' || t.id) AS title_label,
           coalesce(b.label, u.label) AS place_label,
           v.province_code, a.name AS province_name,
           EXISTS (SELECT 1 FROM proof_files f WHERE f.record_type = 'document'
                     AND f.record_id = ld.id AND f.superseded_at IS NULL) AS has_file,
           coalesce(nullif(trim(concat_ws(' ', w.first_name, w.last_name)), ''),
                    w.display_name) AS verified_by_name
    FROM legal_documents ld
    LEFT JOIN document_types dt ON dt.code = ld.doc_type
    LEFT JOIN v_document_owner x ON x.document_id = ld.id
    LEFT JOIN organizations o ON o.id = x.org_id
    LEFT JOIN forest_titles t ON t.id = x.title_id
    LEFT JOIN annual_cut_blocks b ON ld.scope_type = 'aac' AND b.id = ld.scope_id
    LEFT JOIN management_units u ON ld.scope_type = 'ufa' AND u.id = ld.scope_id
    LEFT JOIN v_title_province v ON v.title_id = x.title_id
    LEFT JOIN admin_areas a ON a.code = v.province_code
    LEFT JOIN users w ON w.id = ld.verified_by
    WHERE ld.status <> 'manquant'
"""


async def register() -> list[dict]:
    """Every filed document: to verify first (oldest first), then the latest filed."""
    rows = await db.fetch_all(
        f"SELECT * FROM ({_SELECT}) r ORDER BY r.status <> 'soumis',"
        " CASE WHEN r.status = 'soumis' THEN r.created_at END, r.created_at DESC, r.id DESC"
    )
    return [dict(r) for r in rows]


async def verified(document_id: int) -> dict | None:
    """A document already verified, as an entry of the queue with the result it received."""
    row = await db.fetch_one(f"{_SELECT} AND ld.status <> 'soumis' AND ld.id = $1", document_id)
    if row is None:
        return None
    d = dict(row)
    return {
        **{k: d[k] for k in ("id", "label", "org_name", "created_at", "title_id")},
        **{k: d[k] for k in ("authority", "province_code", "province_name")},
        **authorities.competence(d["authority"]),
        "type": "documents",
        "result": {
            "status": d["status"],
            "finished": d["finished"],
            "motif": d["notes"],
            "verified_at": d["verified_at"],
            "verified_by": d["verified_by_name"],
        },
    }
