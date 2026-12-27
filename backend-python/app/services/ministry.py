"""Ministry cockpit: what waits for a decision, alerts, organisations by province.

Each queue lists the files in their "submitted" status, the authority that
decides them under Loi 016/01 (shown, not yet enforced — a single ``admin`` role
decides, frozen decision §10 pt 3) and the province of the title concerned.
"""

from datetime import date, timedelta

from app.core import fr_format
from app.services import anomalies, authorities, db, deadlines, links

#: queue key -> (label, competent authority, SQL returning id, label, org,
#: created_at, title_id). Statuses are the real "submitted" ones of each table.
QUEUES: dict[str, dict] = {
    "documents": {
        "label": "Pièces légales",
        "authority": "Selon la pièce",
        "sql": """
            SELECT ld.id, COALESCE(dt.label, ld.doc_type) AS label, o.name AS org_name,
                   ld.created_at, x.title_id, COALESCE(ld.authority, dt.authority) AS authority,
                   ld.doc_type AS answer_kind
            FROM legal_documents ld
            LEFT JOIN document_types dt ON dt.code = ld.doc_type
            JOIN v_document_owner x ON x.document_id = ld.id
            LEFT JOIN organizations o ON o.id = x.org_id
            WHERE ld.status = 'soumis'
        """,
    },
    "authorizations": {
        "label": "Autorisations d'exploiter (art. 14)",
        "authority": "Direction Provinciale / DGF",
        "sql": """
            SELECT a.id, a.authorization_type || ' · ' || b.label AS label, o.name AS org_name,
                   a.created_at, u.title_id
            FROM aac_authorizations a
            JOIN annual_cut_blocks b ON b.id = a.aac_id
            JOIN management_units u ON u.id = b.ufa_id
            JOIN forest_titles t ON t.id = u.title_id
            LEFT JOIN organizations o ON o.id = t.holder_org_id
            WHERE a.status = 'soumis'
        """,
    },
    "pao": {
        "label": "PAO d'AAC",
        "authority": "Direction Provinciale",
        "sql": """
            SELECT b.id, 'PAO · ' || b.label AS label, o.name AS org_name,
                   COALESCE(b.pao_submitted_at, b.created_at) AS created_at, u.title_id
            FROM annual_cut_blocks b
            JOIN management_units u ON u.id = b.ufa_id
            JOIN forest_titles t ON t.id = u.title_id
            LEFT JOIN organizations o ON o.id = t.holder_org_id
            WHERE b.status = 'soumis'
        """,
    },
    "studies": {
        "label": "Études PPF / EIE",
        "authority": "DGFAP / DGE",
        "sql": """
            SELECT s.id, upper(s.study_type) || ' · ' || COALESCE(t.reference, 'titre ' || t.id) AS label,
                   o.name AS org_name, s.created_at, s.title_id
            FROM environmental_studies s
            JOIN forest_titles t ON t.id = s.title_id
            LEFT JOIN organizations o ON o.id = t.holder_org_id
            WHERE s.status = 'soumis'
        """,
    },
    "certifications": {
        "label": "Certifications tierces",
        "authority": "DGF",
        "sql": """
            SELECT c.id, c.scheme || COALESCE(' · ' || NULLIF(c.certificate_ref, ''), '') AS label,
                   o.name AS org_name, c.created_at, c.title_id
            FROM certifications c
            LEFT JOIN organizations o ON o.id = c.org_id
            WHERE c.status = 'soumis'
        """,
    },
    "taxes": {
        "label": "Quittances de taxes",
        "authority": "DGI",
        "sql": """
            SELECT r.id, CASE r.tax_type WHEN 'superficie' THEN 'Taxe de superficie'
                       WHEN 'abattage' THEN 'Taxe d''abattage'
                       WHEN 'surveillance' THEN 'Redevance de surveillance'
                       WHEN 'transformation' THEN 'Taxe de transformation'
                       WHEN 'renouvellement' THEN 'Renouvellement'
                       WHEN 'transfert' THEN 'Transfert' ELSE 'Fermage' END
                   || COALESCE(' ' || r.period_year, '')
                   || COALESCE(' · ' || NULLIF(r.receipt_ref, ''), '') AS label,
                   o.name AS org_name, r.created_at, r.title_id
            FROM tax_receipts r
            LEFT JOIN organizations o ON o.id = r.org_id
            WHERE r.status = 'a_verifier'
        """,
    },
    "agreements": {
        "label": "Conventions avec les communautés",
        "authority": "DGF",
        "sql": """
            SELECT a.id, 'Convention · ' || COALESCE(c.name, 'communauté')
                   || COALESCE(' · ' || NULLIF(a.ccc_ref, ''), '') AS label,
                   o.name AS org_name, a.created_at, a.title_id
            FROM community_agreements a
            JOIN forest_titles t ON t.id = a.title_id
            LEFT JOIN organizations o ON o.id = t.holder_org_id
            LEFT JOIN organizations c ON c.id = a.community_org_id
            WHERE a.status = 'soumis'
        """,
    },
    "followups": {
        "label": "Contestations de suites de contrôle",
        "authority": "Selon le contrôle",
        "sql": """
            SELECT f.id, 'Contestation · ' || CASE f.action_type
                       WHEN 'mise_en_demeure' THEN 'Mise en demeure'
                       WHEN 'amende' THEN 'Amende'
                       WHEN 'transaction' THEN 'Transaction'
                       WHEN 'saisie' THEN 'Saisie des produits'
                       WHEN 'suspension' THEN 'Suspension d''activité'
                       ELSE 'Poursuites judiciaires' END
                   || COALESCE(' · ' || CASE WHEN c.pv_reference ILIKE 'PV%' THEN c.pv_reference
                                             ELSE 'PV ' || c.pv_reference END, '') AS label,
                   o.name AS org_name, f.replied_at AS created_at, mu.title_id,
                   CASE c.control_type WHEN 'transformation' THEN 'DGICBVPF'
                        WHEN 'route' THEN 'DGF' ELSE 'Direction Provinciale' END AS authority
            FROM control_followups f
            JOIN field_controls c ON c.id = f.control_id
            LEFT JOIN organizations o ON o.id = c.org_id
            LEFT JOIN annual_cut_blocks b ON b.id = c.aac_id
            LEFT JOIN management_units mu ON mu.id = b.ufa_id
            WHERE f.status = 'conteste'
        """,
    },
    "titles": {
        "label": "Titres forestiers",
        "authority": "DGF",
        "sql": """
            SELECT t.id, t.title_type || ' · ' || COALESCE(t.reference, 'sans référence') AS label,
                   o.name AS org_name, t.created_at, t.id AS title_id
            FROM forest_titles t
            LEFT JOIN organizations o ON o.id = t.holder_org_id
            WHERE t.status = 'demande'
        """,
    },
}


async def _queue_rows(key: str) -> list[dict]:
    q = QUEUES[key]
    rows = await db.fetch_all(
        f"""
        SELECT q.*, v.province_code, a.name AS province_name
        FROM ({q["sql"]}) q
        LEFT JOIN v_title_province v ON v.title_id = q.title_id
        LEFT JOIN admin_areas a ON a.code = v.province_code
        ORDER BY q.created_at NULLS LAST
        LIMIT 200
        """
    )
    out = []
    for r in rows:
        item = dict(r)
        item["type"] = key
        if key == "authorizations":
            item["label"] = fr_format.with_authorization_label(item.get("label"))
        item["authority"] = item.get("authority") or q["authority"]
        item.update(authorities.competence(item["authority"]))
        item["answer_due"], item["answer_ref"] = deadlines.answer_due(
            item.pop("answer_kind", key), item.get("created_at")
        ) or (None, None)
        out.append(item)
    return out


async def inbox() -> dict:
    """Counters per queue (oldest first), anomalies, accounts to link, alerts."""
    queues = []
    for key, q in QUEUES.items():
        stats = await db.fetch_one(
            f"SELECT count(*) AS n, min(q.created_at) AS oldest FROM ({q['sql']}) q"
        )
        queues.append(
            {
                "key": key,
                "label": q["label"],
                "authority": q["authority"],
                **authorities.competence(q["authority"]),
                "count": int((stats or {}).get("n") or 0),
                "oldest_at": (stats or {}).get("oldest"),
            }
        )
    summary = anomalies.summarise(await anomalies.collect())
    orphans = await db.fetch_one(
        "SELECT count(*) AS n FROM users WHERE role = 'company'"
        " AND organization_id IS NULL AND is_active"
    )
    open_anomalies = int(summary.get("ouvertes") or 0)
    queues.append(
        {
            "key": "anomalies",
            "label": "Anomalies ouvertes",
            "authority": "DGF / Direction Provinciale",
            "count": open_anomalies,
            "oldest_at": None,
        }
    )
    queues.append(
        {
            "key": "orphans",
            "label": "Comptes à rattacher",
            "authority": "DGF",
            "count": int((orphans or {}).get("n") or 0),
            "oldest_at": None,
        }
    )
    docs = await db.fetch_one(
        "SELECT count(*) FILTER (WHERE status = 'valide' AND expires_at < CURRENT_DATE) AS expired"
        " FROM legal_documents ld"
        f" WHERE NOT coalesce({links.FINISHED_STEP_SQL}, FALSE)"
    )
    taxes = await db.fetch_one(
        "SELECT count(*) AS n, coalesce(sum(amount_fcfa), 0) AS amount FROM tax_dues"
        " WHERE receipt_id IS NULL AND due_at < CURRENT_DATE"
    )
    alerts = []
    hard = sum(
        int(t.get("ouvertes") or 0)
        for t in summary.get("by_type", [])
        if t.get("severity") == anomalies.HARD
    )
    if hard:
        alerts.append({"level": "risk", "kind": "anomalies_hard", "count": hard})
    if docs and docs.get("expired"):
        alerts.append({"level": "warn", "kind": "documents_expired", "count": int(docs["expired"])})
    if taxes and taxes.get("n"):
        alerts.append(
            {
                "level": "warn",
                "kind": "taxes_overdue",
                "count": int(taxes["n"]),
                "amount_fcfa": float(taxes.get("amount") or 0),
            }
        )
    statements = [s for s in await deadlines.statements_missing() if s["overdue"]]
    if statements:
        alerts.append({"level": "warn", "kind": "statements_overdue", "count": len(statements)})
    aac_late = [a for a in await deadlines.aac_open_too_long() if a["overdue"]]
    if aac_late:
        alerts.append({"level": "risk", "kind": "aac_open_too_long", "count": len(aac_late)})
    near = date.today() + timedelta(days=deadlines.ANSWER_NOTICE_DAYS)
    due = [i for i in await inbox_items() if i.get("answer_due") and i["answer_due"] <= near]
    if due:
        alerts.append({"level": "risk", "kind": "answers_due", "count": len(due)})
    return {
        "total": sum(q["count"] for q in queues),
        "queues": queues,
        "alerts": alerts,
    }


async def inbox_items(kind: str | None = None, province: str | None = None) -> list[dict]:
    """Every pending file, oldest first, optionally one type / one province."""
    keys = [kind] if kind in QUEUES else list(QUEUES)
    items: list[dict] = []
    for key in keys:
        items.extend(await _queue_rows(key))
    if province:
        items = [i for i in items if i.get("province_code") == province]
    items.sort(key=lambda i: (i.get("created_at") is None, str(i.get("created_at") or "")))
    return items


async def organisations(province: str | None = None, org_type: str | None = None) -> list[dict]:
    """Legal entities with type, profile, provinces of their titles and health."""
    rows = await db.fetch_all(
        """
        SELECT o.id, o.org_type, o.name, o.profile_code, p.label AS profile_label, o.is_active,
               o.tax_id, o.email, o.phone,
               (SELECT count(*) FROM forest_titles t WHERE t.holder_org_id = o.id) AS titles,
               (SELECT coalesce(sum(t.surface_ha), 0) FROM forest_titles t
                 WHERE t.holder_org_id = o.id
                   AND t.status IN ('exploration', 'provisoire', 'actif')) AS surface_ha,
               (SELECT array_remove(array_agg(DISTINCT v.province_code), NULL)
                  FROM forest_titles t JOIN v_title_province v ON v.title_id = t.id
                 WHERE t.holder_org_id = o.id) AS provinces,
               (SELECT count(*) FROM users u WHERE u.organization_id = o.id AND u.is_active) AS accounts,
               (SELECT count(*) FROM legal_documents ld
                 WHERE ld.scope_type = 'company' AND ld.scope_id = o.id
                   AND (ld.status IN ('manquant', 'rejete', 'complement', 'expire')
                        OR (ld.status = 'valide' AND ld.expires_at < CURRENT_DATE)))
               + (SELECT count(*) FROM unnest(p.doc_required) AS required(code)
                   WHERE NOT EXISTS (SELECT 1 FROM legal_documents ld
                     WHERE ld.scope_type = 'company' AND ld.scope_id = o.id
                       AND ld.doc_type = required.code)) AS documents_missing,
               (SELECT count(*) FROM legal_documents ld
                 WHERE ld.scope_type = 'company' AND ld.scope_id = o.id
                   AND ld.status = 'soumis') AS documents_pending,
               (SELECT count(*) FROM tax_dues d
                 WHERE d.org_id = o.id AND d.receipt_id IS NULL AND d.due_at < CURRENT_DATE) AS taxes_overdue
        FROM organizations o
        LEFT JOIN org_profiles p ON p.code = o.profile_code
        ORDER BY o.name
        """
    )
    out = []
    for r in rows:
        item = dict(r)
        item["provinces"] = list(item.get("provinces") or [])
        item["surface_ha"] = float(item.get("surface_ha") or 0)
        if province and province not in item["provinces"]:
            continue
        if org_type and item["org_type"] != org_type:
            continue
        out.append(item)
    return out


async def provinces_summary() -> list[dict]:
    """The 9 provinces: organisations, titles, granted area and AAC."""
    rows = await db.fetch_all(
        """
        WITH placed AS (
            SELECT v.province_code, t.id, t.holder_org_id, t.surface_ha,
                   t.status IN ('exploration', 'provisoire', 'actif') AS granted
            FROM v_title_province v
            JOIN forest_titles t ON t.id = v.title_id
        ), title_sums AS (
            SELECT province_code,
                   count(DISTINCT holder_org_id) AS organisations,
                   count(*) AS titles,
                   sum(surface_ha) FILTER (WHERE granted) AS surface_ha
            FROM placed GROUP BY province_code
        ), aac_sums AS (
            SELECT p.province_code,
                   count(*) AS aac,
                   count(*) FILTER (WHERE b.status = 'ouvert') AS aac_open
            FROM placed p
            JOIN management_units u ON u.title_id = p.id
            JOIN annual_cut_blocks b ON b.ufa_id = u.id
            GROUP BY p.province_code
        )
        SELECT a.code, a.name,
               coalesce(t.organisations, 0) AS organisations,
               coalesce(t.titles, 0) AS titles,
               coalesce(t.surface_ha, 0) AS surface_ha,
               coalesce(c.aac, 0) AS aac,
               coalesce(c.aac_open, 0) AS aac_open
        FROM admin_areas a
        LEFT JOIN title_sums t ON t.province_code = a.code
        LEFT JOIN aac_sums c ON c.province_code = a.code
        WHERE a.level = 1
        ORDER BY organisations DESC, a.name
        """
    )
    return [dict(r, surface_ha=float(r["surface_ha"] or 0)) for r in rows]
