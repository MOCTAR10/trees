"""Forest titles as the Ministry reads them: the national register, then the file of one title.

A title carries its right (conventions), its UFA and their annual cut blocks, and
the pieces filed at each of these levels (``v_compliance_piece``).
"""

from app.services import db, deadlines, links, ministry

_SELECT = """
    SELECT t.id, t.title_type, t.reference, t.status, t.zone, t.surface_ha, t.created_at,
           t.exploration_start, t.exploration_end, t.pa_approved_at, t.grant_ref, t.grant_date,
           t.decision_motif, t.decided_at, t.holder_org_id, o.name AS holder_name,
           v.province_code, v.province_source, a.name AS province_name,
           coalesce(c.aac, 0) AS aac, coalesce(c.aac_open, 0) AS aac_open,
           CASE WHEN t.status = 'exploration' THEN t.exploration_end
                WHEN t.status IN ('provisoire', 'actif') THEN k.end_date END AS ends_at
    FROM forest_titles t
    LEFT JOIN organizations o ON o.id = t.holder_org_id
    LEFT JOIN v_title_province v ON v.title_id = t.id
    LEFT JOIN admin_areas a ON a.code = v.province_code
    LEFT JOIN LATERAL (
        SELECT count(*) AS aac, count(*) FILTER (WHERE b.status = 'ouvert') AS aac_open
        FROM annual_cut_blocks b JOIN management_units u ON u.id = b.ufa_id
        WHERE u.title_id = t.id
    ) c ON TRUE
    LEFT JOIN LATERAL (
        SELECT end_date FROM title_conventions
        WHERE title_id = t.id AND status = 'active'
        ORDER BY convention_type = 'definitive' DESC, id DESC LIMIT 1
    ) k ON TRUE
"""

_PIECES_SQL = f"""
    SELECT p.record_type, p.record_id, p.code, coalesce(dt.label, p.code) AS label,
           p.reference, p.status, p.ufa_id, p.aac_id,
           CASE p.record_type WHEN 'document' THEN ld.expires_at
                WHEN 'authorization' THEN w.valid_to WHEN 'study' THEN s.valid_to END AS expires_at,
           CASE WHEN p.status IN ('rejete', 'complement') THEN
                coalesce(ld.notes, w.decision_motif, s.decision_motif) END AS motif,
           coalesce({links.FINISHED_STEP_SQL}, FALSE) AS finished,
           f.id AS file_id, f.file_name, f.mime_type
    FROM v_compliance_piece p
    LEFT JOIN document_types dt ON dt.code = p.code
    LEFT JOIN legal_documents ld ON p.record_type = 'document' AND ld.id = p.record_id
    LEFT JOIN aac_authorizations w ON p.record_type = 'authorization' AND w.id = p.record_id
    LEFT JOIN environmental_studies s ON p.record_type = 'study' AND s.id = p.record_id
    LEFT JOIN LATERAL (
        SELECT id, file_name, mime_type FROM proof_files
        WHERE record_type = p.record_type AND record_id = p.record_id AND superseded_at IS NULL
        ORDER BY id DESC LIMIT 1
    ) f ON TRUE
    WHERE p.title_id = $1 AND p.record_type <> 'convention'
    ORDER BY label, p.record_id
"""


async def register() -> list[dict]:
    """Every title with its holder, province, cut blocks, end of its right and files to verify."""
    pending = " UNION ALL ".join(
        f"SELECT q.title_id FROM ({q['sql']}) q" for q in ministry.QUEUES.values()
    )
    rows = await db.fetch_all(
        f"""
        SELECT r.*, coalesce(n.pending, 0) AS pending
        FROM ({_SELECT}) r
        LEFT JOIN (SELECT title_id, count(*) AS pending FROM ({pending}) x GROUP BY title_id) n
               ON n.title_id = r.id
        ORDER BY r.title_type, r.reference
        """
    )
    return [dict(r) for r in rows]


async def sheet(title_id: int) -> dict | None:
    """The file of one title: its right, its UFA and AAC, its pieces, what waits for a decision."""
    row = await db.fetch_one(f"{_SELECT} WHERE t.id = $1", title_id)
    if row is None:
        return None
    conventions = await db.fetch_all(
        """
        SELECT c.id, c.convention_type, c.reference, c.signed_at, c.start_date, c.end_date,
               c.surface_ha, c.status, c.attestation_ref, c.attestation_issued_at,
               c.document_id, c.attestation_document_id, c.decision_motif
        FROM title_conventions c WHERE c.title_id = $1
        ORDER BY c.convention_type = 'definitive' DESC, c.id DESC
        """,
        title_id,
    )
    units = await db.fetch_all(
        "SELECT id, label, surface_ha, plan_amenagement_ref, rotation_years"
        " FROM management_units WHERE title_id = $1 ORDER BY label",
        title_id,
    )
    blocks = await db.fetch_all(
        "SELECT b.id, b.ufa_id, b.label, b.campaign_year, b.surface_ha, b.possibility_m3,"
        " b.origin, b.status, b.pao_reference, b.opened_at, b.closed_at, b.pao_decision, b.pao_motif,"
        " EXISTS (SELECT 1 FROM aac_authorizations w WHERE w.aac_id = b.id"
        "   AND w.status = 'delivre' AND (w.valid_to IS NULL OR w.valid_to >= CURRENT_DATE))"
        "   AS permit_verified"
        " FROM annual_cut_blocks b JOIN management_units u ON u.id = b.ufa_id"
        " WHERE u.title_id = $1 ORDER BY b.campaign_year DESC NULLS LAST, b.label",
        title_id,
    )
    act = await db.fetch_one(
        "SELECT id AS file_id, file_name, mime_type FROM proof_files WHERE record_type = 'title'"
        " AND record_id = $1 AND superseded_at IS NULL ORDER BY id DESC LIMIT 1",
        title_id,
    )
    aacs: dict[int, list[dict]] = {}
    for b in blocks:
        close_by = deadlines.aac_deadline(b["opened_at"]) if b["status"] == "ouvert" else None
        aacs.setdefault(b["ufa_id"], []).append({**dict(b), "close_by": close_by})
    return {
        **dict(row),
        "act": dict(act) if act else None,
        "conventions": [dict(c) for c in conventions],
        "units": [{**dict(u), "aacs": aacs.get(u["id"], [])} for u in units],
        "pieces": [dict(p) for p in await db.fetch_all(_PIECES_SQL, title_id)],
        "pending": [i for i in await ministry.inbox_items() if i.get("title_id") == title_id],
    }
