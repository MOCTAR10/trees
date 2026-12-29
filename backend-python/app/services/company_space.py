"""Company space: what the operator must do, what the Ministry decided, what it found.

Everything is derived at read time from the domain tables (no inbox table): the
pieces to provide or correct wherever they were filed, the dues, the logs to fell /
ship / receive, the legal deadlines, the files waiting for the Ministry, its recent
decisions with their reasons and its anomalies that concern the organisation.
"""

from datetime import UTC, date, datetime, timedelta

from app.core import fr_format
from app.services import (
    anomalies,
    authorities,
    compliance,
    db,
    deadlines,
    mill,
)

DECISION_WINDOW_DAYS = 120
CERT_NOTICE_DAYS = 60
TAX_NOTICE_DAYS = 60

#: Profiles that hold no forest title, and those that run a mill.
_NO_FELLING = {"transformateur", "negoce_export"}
_MILLS = {"transformateur", "integre"}
#: Reminders addressed to the Ministry itself: the company can do nothing about them.
_INTERNAL_ANOMALIES = {"piece_non_verifiee"}
_STATE = {
    "manquant": "à fournir",
    "expire": "à renouveler (expiré)",
    "rejete": "à corriger (non conforme)",
    "complement": "à compléter",
}

_TAX_LABELS = {
    "superficie": "Taxe de superficie",
    "abattage": "Taxe d'abattage",
    "surveillance": "Redevance de surveillance",
}


def _iso(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)


def _todo(kind: str, level: str, label: str, target: str, **extra) -> dict:
    return {"kind": kind, "level": level, "label": label, "target": target, **extra}


def _many(n: int, one: str, more: str) -> str:
    return f"{n} {one if n == 1 else more}"


#: Files the Ministry sent back and that nothing newer replaces.
_RETURNED_SQL = """
SELECT 'document' AS kind, 'documents' AS target, ld.id, ld.doc_type,
       COALESCE(dt.label, ld.doc_type) AS label,
       ld.status, ld.notes AS motif
FROM legal_documents ld
LEFT JOIN document_types dt ON dt.code = ld.doc_type
JOIN v_document_owner x ON x.document_id = ld.id
WHERE x.org_id = $1 AND ld.status IN ('rejete', 'complement')
UNION ALL
SELECT 'pao', 'titres', b.id, NULL, 'PAO · ' || b.label, 'rejete', b.pao_motif
FROM annual_cut_blocks b
JOIN management_units u ON u.id = b.ufa_id
JOIN forest_titles t ON t.id = u.title_id
WHERE t.holder_org_id = $1 AND b.status = 'prepare' AND b.pao_decision = 'rejete'
UNION ALL
SELECT 'study', 'titres', s.id, NULL, upper(s.study_type) || ' · ' || COALESCE(t.reference, ''),
       'rejete', s.decision_motif
FROM environmental_studies s
JOIN forest_titles t ON t.id = s.title_id
WHERE t.holder_org_id = $1 AND s.status = 'rejete' AND NOT EXISTS (
    SELECT 1 FROM environmental_studies n
    WHERE n.title_id = s.title_id AND n.study_type = s.study_type AND n.id > s.id)
UNION ALL
SELECT 'authorization', 'titres', a.id, NULL, a.authorization_type || ' · ' || b.label,
       'rejete', a.decision_motif
FROM aac_authorizations a
JOIN annual_cut_blocks b ON b.id = a.aac_id
JOIN management_units u ON u.id = b.ufa_id
JOIN forest_titles t ON t.id = u.title_id
WHERE t.holder_org_id = $1 AND a.status = 'rejete' AND NOT EXISTS (
    SELECT 1 FROM aac_authorizations n WHERE n.aac_id = a.aac_id AND n.id > a.id)
UNION ALL
SELECT 'agreement', 'ccc', a.id, NULL, 'Convention · ' || COALESCE(o.name, a.ccc_ref, ''),
       'rejete', a.decision_motif
FROM community_agreements a
JOIN forest_titles t ON t.id = a.title_id
LEFT JOIN organizations o ON o.id = a.community_org_id
WHERE t.holder_org_id = $1 AND a.status = 'rejete' AND NOT EXISTS (
    SELECT 1 FROM community_agreements n
    WHERE n.title_id = a.title_id AND n.community_org_id = a.community_org_id AND n.id > a.id)
UNION ALL
SELECT 'receipt', 'taxes', r.id, NULL, 'Quittance · ' || r.tax_type || COALESCE(' ' || r.period_year, ''),
       'rejete', r.decision_motif
FROM tax_receipts r
WHERE r.org_id = $1 AND r.status = 'non_conforme' AND NOT EXISTS (
    SELECT 1 FROM tax_receipts n
    WHERE n.org_id = r.org_id AND n.tax_type = r.tax_type
      AND n.period_year IS NOT DISTINCT FROM r.period_year AND n.id > r.id)
UNION ALL
SELECT 'title', 'titres', t.id, NULL, t.title_type || ' · ' || COALESCE(t.reference, ''),
       'rejete', t.decision_motif
FROM forest_titles t
WHERE t.holder_org_id = $1 AND t.status = 'rejete' AND NOT EXISTS (
    SELECT 1 FROM forest_titles n
    WHERE n.holder_org_id = t.holder_org_id AND n.title_type = t.title_type AND n.id > t.id)
"""


def _file_label(kind: str, label: str) -> str:
    if kind == "authorization":
        return fr_format.with_authorization_label(label)
    if kind == "receipt":
        for code, name in fr_format.TAX_TYPE_LABEL.items():
            label = label.replace(f"· {code}", f"· {name}")
    return label


async def _returned(org_id: int, required: list[dict]) -> list[dict]:
    """Pieces to provide or correct: those of the profile, then every other file sent back."""
    sent_back = [dict(r) for r in await db.fetch_all(_RETURNED_SQL, org_id)]
    motifs = {r["id"]: r["motif"] for r in sent_back if r["kind"] == "document"}
    items = []
    seen = set()
    for piece in required:
        if piece["status"] not in _STATE:
            continue
        document_id = piece["record_id"] if piece.get("record_type") == "document" else None
        seen.add(document_id)
        items.append(
            _todo(
                "document",
                "warn" if piece["status"] == "complement" else "risk",
                f"{piece.get('label') or piece['code']} : {_STATE[piece['status']]}",
                {"aac": "titres"}.get(piece.get("scope_type"), "documents"),
                doc_type=piece["code"],
                status=piece["status"],
                motif=motifs.get(document_id),
            )
        )
    current = {p["code"] for p in required if p["status"] in ("valide", "soumis")}
    for r in sent_back:
        if r["kind"] == "document" and (r["id"] in seen or r["doc_type"] in current):
            continue
        items.append(
            _todo(
                "returned",
                "warn" if r["status"] == "complement" else "risk",
                f"{_file_label(r['kind'], r['label'])} : {_STATE[r['status']]}",
                r["target"],
                record=r["kind"],
                record_id=r["id"],
                motif=r["motif"],
            )
        )
    return items


async def _dues(org_id: int) -> list[dict]:
    """Taxes the administration claimed and no receipt settles, late or due soon."""
    rows = await db.fetch_all(
        "SELECT id, tax_type, period_year, due_at, amount_fcfa FROM tax_dues"
        " WHERE org_id = $1 AND receipt_id IS NULL AND due_at IS NOT NULL"
        " AND due_at <= CURRENT_DATE + $2::int ORDER BY due_at",
        org_id,
        TAX_NOTICE_DAYS,
    )
    items = []
    for r in rows:
        late = r["due_at"] < date.today()
        name = " ".join(
            str(x) for x in (_TAX_LABELS.get(r["tax_type"], r["tax_type"]), r["period_year"]) if x
        )
        when = fr_format.fr_date(r["due_at"])
        items.append(
            _todo(
                "tax",
                "risk" if late else "info",
                f"{name} : en retard depuis le {when} (art. 283)"
                if late
                else f"{name} : à payer avant le {when}",
                "taxes",
                amount_fcfa=r["amount_fcfa"],
            )
        )
    return items


async def _open_blocks(org_id: int) -> tuple[list[int], int]:
    """AACs where the organisation may cut today, and how many it holds in all."""
    rows = await db.fetch_all(
        "SELECT b.id FROM annual_cut_blocks b JOIN management_units u ON u.id = b.ufa_id"
        " JOIN forest_titles t ON t.id = u.title_id WHERE t.holder_org_id = $1",
        org_id,
    )
    ids = [r["id"] for r in rows]
    return [i for i in ids if await compliance.authorization_gate(i, org_id) is None], len(ids)


async def _logs(org_id: int, company_user_id: int | None, open_ids: list[int]) -> dict:
    row = await db.fetch_one(
        """
        SELECT count(*) FILTER (WHERE r.status = 'inventorie' AND r.abandon_code IS NULL
                   AND COALESCE(r.inventory_destination, 'abattre') = 'abattre'
                   AND r.aac_id = ANY($3::int[])) AS to_fell,
               count(*) FILTER (WHERE r.status = 'abattu' AND r.abandon_code IS NULL AND NOT EXISTS (
                   SELECT 1 FROM transport_documents d
                   WHERE d.tree_codes ? r.tree_code AND d.status IN ('brouillon', 'emis'))
               ) AS to_ship,
               count(*) FILTER (WHERE r.status = 'receptionne') AS to_process,
               count(*) FILTER (WHERE r.status IN ('abattu', 'receptionne')
                   AND r.abandon_code IS NULL) AS in_stock
        FROM tree_registry r
        WHERE r.custodian_org_id = $1
           OR (r.custodian_org_id IS NULL AND r.company_id = $2)
        """,
        org_id,
        company_user_id,
        open_ids,
    )
    return {
        k: int((row or {}).get(k) or 0) for k in ("to_fell", "to_ship", "to_process", "in_stock")
    }


def _late(due: date, overdue: bool) -> str:
    day = fr_format.fr_date(due)
    return f" : en retard depuis le {day}" if overdue else f" avant le {day}"


async def todo(org_id: int, required: list[dict], logs: dict) -> list[dict]:
    items: list[dict] = [*await _returned(org_id, required), *await _dues(org_id)]

    unproved = await db.fetch_all(
        """
        SELECT b.id, b.label FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        WHERE t.holder_org_id = $1 AND NOT EXISTS (
            SELECT 1 FROM proof_files f WHERE f.record_type = 'aac_felling_log'
               AND f.record_id = b.id AND f.superseded_at IS NULL)
          AND EXISTS (
            SELECT 1 FROM tree_registry r WHERE r.aac_id = b.id
               AND r.status IN ('abattu', 'transporte', 'receptionne', 'transforme'))
        ORDER BY b.id
        """,
        org_id,
    )
    for r in unproved:
        items.append(
            _todo(
                "felling_log",
                "warn",
                f"Joindre le carnet d'abattage · {r['label']} (art. 49)",
                "abattage",
                aac_id=r["id"],
            )
        )

    for kind, target, label in (
        (
            "to_fell",
            "abattage",
            _many(logs["to_fell"], "arbre à abattre", "arbres à abattre")
            + " dans vos AAC autorisées",
        ),
        (
            "to_ship",
            "tracabilite",
            _many(logs["to_ship"], "grume abattue", "grumes abattues")
            + " sans document de transport",
        ),
        (
            "to_process",
            "usine",
            _many(logs["to_process"], "grume reçue", "grumes reçues") + " à transformer",
        ),
    ):
        if logs[kind]:
            items.append(_todo(kind, "info", label, target, count=logs[kind]))

    slips = await db.fetch_one(
        """
        SELECT count(*) FILTER (WHERE org_id = $1 AND status = 'brouillon') AS drafts,
               count(*) FILTER (WHERE destination_org_id = $1 AND status = 'emis') AS incoming
        FROM transport_documents
        """,
        org_id,
    )
    if slips and slips["drafts"]:
        items.append(
            _todo(
                "slip_draft",
                "warn",
                _many(slips["drafts"], "document de transport", "documents de transport")
                + " : départ à confirmer",
                "tracabilite",
                count=slips["drafts"],
            )
        )
    if slips and slips["incoming"]:
        items.append(
            _todo(
                "slip_incoming",
                "warn",
                _many(slips["incoming"], "chargement", "chargements")
                + " en route vers vous, à réceptionner",
                "tracabilite",
                count=slips["incoming"],
            )
        )

    certs = await db.fetch_all(
        "SELECT id, scheme, valid_to FROM certifications"
        " WHERE org_id = $1 AND status = 'actif' AND valid_to IS NOT NULL"
        " AND valid_to <= CURRENT_DATE + $2::int",
        org_id,
        CERT_NOTICE_DAYS,
    )
    for c in certs:
        items.append(
            _todo(
                "certification",
                "info",
                f"Certificat {c['scheme']} (facultatif) : valable jusqu'au"
                f" {fr_format.fr_date(c['valid_to'])}",
                "cert",
                certification_id=c["id"],
            )
        )
    for s in await deadlines.statements_missing(org_id):
        items.append(
            _todo(
                "statement",
                "risk" if s["overdue"] else "warn",
                f"État annuel {s['year']} à transmettre"
                + _late(s["due"], s["overdue"])
                + " (art. 50 et 137)",
                "tracabilite",
                year=s["year"],
            )
        )
    for q in await deadlines.quarters_missing(org_id):
        items.append(
            _todo(
                "quarter",
                "risk" if q["overdue"] else "warn",
                f"État du {'1er' if q['quarter'] == 1 else str(q['quarter']) + 'e'} trimestre {q['year']}"
                f" à transmettre{_late(q['due'], q['overdue'])} (art. 136 et 230)",
                "tracabilite",
                year=q["year"],
                quarter=q["quarter"],
            )
        )
    for c in await deadlines.logbooks_missing(org_id):
        items.append(
            _todo(
                "logbook",
                "risk" if c["overdue"] else "warn",
                f"Carnet de chantier {c['year']}, remis à l'Inspection Provinciale : à joindre"
                f"{_late(c['due'], c['overdue'])} (art. 133)",
                "documents",
                doc_type="carnet_chantier_df10",
            )
        )
    for a in await deadlines.aac_open_too_long(org_id):
        items.append(
            _todo(
                "aac_deadline",
                "risk" if a["overdue"] else "warn",
                f"{a['label']} : ouverte depuis plus de 3 ans, coupe arrêtée depuis le"
                f" {fr_format.fr_date(a['deadline'])} (art. 48)"
                if a["overdue"]
                else f"{a['label']} : coupe possible jusqu'au {fr_format.fr_date(a['deadline'])},"
                " 3 ans après l'ouverture (art. 48)",
                "titres",
                aac_id=a["id"],
            )
        )
    for a in await deadlines.authorizations_expiring(org_id):
        items.append(
            _todo(
                "authorization_expiring",
                "warn",
                f"Autorisation {a['aac_label']} : fin de validité le {fr_format.fr_date(a['valid_to'])}",
                "titres",
                authorization_id=a["id"],
            )
        )
    for d in await deadlines.documents_expiring(org_id):
        items.append(
            _todo(
                "document_expiring",
                "warn",
                f"{d['label']} : expire le {fr_format.fr_date(d['expires_at'])}",
                "documents",
                document_id=d["id"],
            )
        )
    for alert in await mill.yield_alerts():
        if alert["org_id"] == org_id:
            items.append(
                _todo(
                    "mill_yield",
                    "warn",
                    f"Registre de transformation : {fr_format.fr_num(alert['output_m3'], 1)} m³"
                    f" produits pour {fr_format.fr_num(alert['input_m3'], 1)} m³ reçus"
                    " — vérifiez vos entrées",
                    "usine",
                )
            )
    order = {"risk": 0, "warn": 1, "info": 2}
    items.sort(key=lambda i: order.get(i["level"], 3))
    return items


_DECISIONS_SQL = """
SELECT * FROM (
    SELECT 'documents' AS kind, ld.id, COALESCE(dt.label, ld.doc_type) AS label, ld.status,
           ld.notes AS motif, ld.verified_at AS decided_at
    FROM legal_documents ld
    LEFT JOIN document_types dt ON dt.code = ld.doc_type
    JOIN v_document_owner x ON x.document_id = ld.id
    WHERE ld.status IN ('valide', 'rejete', 'complement') AND ld.verified_at IS NOT NULL
      AND x.org_id = $1
  UNION ALL
    SELECT 'authorizations', a.id, a.authorization_type || ' · ' || b.label, a.status,
           a.decision_motif, a.verified_at
    FROM aac_authorizations a
    JOIN annual_cut_blocks b ON b.id = a.aac_id
    JOIN management_units mu ON mu.id = b.ufa_id
    JOIN forest_titles t ON t.id = mu.title_id
    WHERE t.holder_org_id = $1 AND a.status IN ('delivre', 'rejete')
  UNION ALL
    SELECT 'pao', b.id, b.label, b.pao_decision, b.pao_motif, b.pao_decided_at
    FROM annual_cut_blocks b
    JOIN management_units mu ON mu.id = b.ufa_id
    JOIN forest_titles t ON t.id = mu.title_id
    WHERE t.holder_org_id = $1 AND b.pao_decision IS NOT NULL AND b.status <> 'soumis'
  UNION ALL
    SELECT 'studies', s.id, upper(s.study_type) || ' · ' || COALESCE(t.reference, ''), s.status,
           s.decision_motif, s.decided_at
    FROM environmental_studies s JOIN forest_titles t ON t.id = s.title_id
    WHERE t.holder_org_id = $1 AND s.status IN ('valide', 'rejete')
  UNION ALL
    SELECT 'certifications', c.id, c.scheme || ' · ' || COALESCE(c.certificate_ref, ''), c.status,
           c.decision_motif, c.verified_at
    FROM certifications c
    WHERE c.org_id = $1 AND c.status IN ('actif', 'suspendu', 'rejete') AND c.verified_at IS NOT NULL
  UNION ALL
    SELECT 'taxes', r.id, COALESCE(r.receipt_ref, r.tax_type), r.status,
           r.decision_motif, r.verified_at
    FROM tax_receipts r
    WHERE r.org_id = $1 AND r.verified_at IS NOT NULL
  UNION ALL
    SELECT 'agreements', a.id, COALESCE(o.name, a.ccc_ref, ''), a.status,
           a.decision_motif, a.verified_at
    FROM community_agreements a JOIN forest_titles t ON t.id = a.title_id
    LEFT JOIN organizations o ON o.id = a.community_org_id
    WHERE t.holder_org_id = $1 AND a.verified_at IS NOT NULL
  UNION ALL
    SELECT 'titles', t.id, t.title_type || ' · ' || COALESCE(t.reference, 'titre ' || t.id), t.status,
           t.decision_motif, t.decided_at
    FROM forest_titles t
    WHERE t.holder_org_id = $1 AND t.decided_at IS NOT NULL
) x
WHERE x.decided_at IS NULL OR x.decided_at >= $2
ORDER BY x.decided_at DESC NULLS LAST
LIMIT 60
"""

_REJECTED = {"non_conforme", "rejetee", "rejete", "suspendu", "retire"}
_QUEUE_AUTHORITY = {
    "documents": None,
    "authorizations": "Direction Provinciale / DGF",
    "pao": "Direction Provinciale",
    "studies": "DGFAP / DGE",
    "certifications": "DGF",
    "taxes": "DGI",
    "agreements": "DGF",
    "titles": "DGF",
}


async def decisions(org_id: int) -> list[dict]:
    since = datetime.now(UTC) - timedelta(days=DECISION_WINDOW_DAYS)
    rows = await db.fetch_all(_DECISIONS_SQL, org_id, since)
    out = []
    for r in rows:
        item = dict(r)
        item["decided_at"] = _iso(item.get("decided_at"))
        if item["status"] == "complement":
            item["outcome"] = "complement"
        else:
            item["outcome"] = "rejet" if item["status"] in _REJECTED else "accord"
        if item["kind"] == "authorizations":
            item["label"] = fr_format.with_authorization_label(item["label"])
        item.update(authorities.competence(_QUEUE_AUTHORITY.get(item["kind"])))
        out.append(item)
    return out


#: Files sent to the Ministry and not concluded yet, oldest first.
_WAITING_SQL = """
SELECT 'documents' AS kind, ld.id, COALESCE(dt.label, ld.doc_type) AS label, ld.created_at AS sent_at
FROM legal_documents ld
LEFT JOIN document_types dt ON dt.code = ld.doc_type
JOIN v_document_owner x ON x.document_id = ld.id
WHERE x.org_id = $1 AND ld.status = 'soumis'
UNION ALL
SELECT 'pao', b.id, b.label, b.pao_submitted_at
FROM annual_cut_blocks b
JOIN management_units u ON u.id = b.ufa_id
JOIN forest_titles t ON t.id = u.title_id
WHERE t.holder_org_id = $1 AND b.status = 'soumis'
UNION ALL
SELECT 'authorizations', a.id, a.authorization_type || ' · ' || b.label, a.created_at
FROM aac_authorizations a
JOIN annual_cut_blocks b ON b.id = a.aac_id
JOIN management_units u ON u.id = b.ufa_id
JOIN forest_titles t ON t.id = u.title_id
WHERE t.holder_org_id = $1 AND a.status = 'soumis'
UNION ALL
SELECT 'studies', s.id, upper(s.study_type) || ' · ' || COALESCE(t.reference, ''), s.created_at
FROM environmental_studies s JOIN forest_titles t ON t.id = s.title_id
WHERE t.holder_org_id = $1 AND s.status = 'soumis'
UNION ALL
SELECT 'certifications', c.id, c.scheme || ' · ' || COALESCE(c.certificate_ref, ''), c.created_at
FROM certifications c WHERE c.org_id = $1 AND c.status = 'soumis'
UNION ALL
SELECT 'taxes', r.id, COALESCE(r.receipt_ref, r.tax_type), r.created_at
FROM tax_receipts r WHERE r.org_id = $1 AND r.status = 'a_verifier'
UNION ALL
SELECT 'agreements', a.id, COALESCE(o.name, a.ccc_ref, ''), a.created_at
FROM community_agreements a JOIN forest_titles t ON t.id = a.title_id
LEFT JOIN organizations o ON o.id = a.community_org_id
WHERE t.holder_org_id = $1 AND a.status = 'soumis'
UNION ALL
SELECT 'titles', t.id, t.title_type || ' · ' || COALESCE(t.reference, ''), t.created_at
FROM forest_titles t WHERE t.holder_org_id = $1 AND t.status = 'demande'
ORDER BY sent_at NULLS LAST
"""


async def waiting(org_id: int) -> list[dict]:
    out = []
    for r in await db.fetch_all(_WAITING_SQL, org_id):
        item = dict(r)
        item["label"] = fr_format.with_authorization_label(item["label"])
        item["sent_at"] = _iso(item["sent_at"])
        out.append(item)
    return out


async def org_anomalies(org_id: int) -> list[dict]:
    items = await anomalies.collect()
    return [
        i
        for i in items
        if i.get("org_id") == org_id
        and i["review_status"] == "ouverte"
        and i["type"] not in _INTERNAL_ANOMALIES
    ]


async def _areas(org_id: int, profile: str | None, blocks: int) -> dict:
    """Work areas that make sense for the organisation: its profile, or what it already did."""
    used = await db.fetch_one(
        "SELECT EXISTS (SELECT 1 FROM forest_titles t WHERE t.holder_org_id = $1"
        "   AND t.status <> 'rejete') AS titles,"
        " EXISTS (SELECT 1 FROM mill_outputs m WHERE m.org_id = $1) OR EXISTS ("
        "   SELECT 1 FROM transport_documents d WHERE d.destination_org_id = $1) AS mill",
        org_id,
    )
    used = used or {}
    return {
        "felling": profile not in _NO_FELLING or bool(blocks) or bool(used.get("titles")),
        "mill": profile in _MILLS or bool(used.get("mill")),
    }


async def _amount_due(org_id: int) -> dict:
    row = await db.fetch_one(
        "SELECT coalesce(sum(amount_fcfa), 0) AS amount, min(due_at) AS next_due, count(*) AS n"
        " FROM tax_dues WHERE org_id = $1 AND receipt_id IS NULL",
        org_id,
    )
    row = row or {}
    return {
        "count": int(row.get("n") or 0),
        "amount_fcfa": float(row.get("amount") or 0),
        "next_due": _iso(row.get("next_due")),
    }


async def space(user: dict) -> dict:
    org_id = user.get("organization_id")
    if org_id is None:
        return {
            "organization": None,
            "todo": [],
            "decisions": [],
            "anomalies": [],
            "controls": [],
        }
    org = await db.fetch_one(
        "SELECT id, name, org_type, profile_code FROM organizations WHERE id = $1", org_id
    )
    company_user = user["id"] if user.get("role") == "company" else user.get("company_id")
    required = await compliance.required_pieces(org_id)
    open_ids, blocks = await _open_blocks(org_id)
    logs = await _logs(org_id, company_user, open_ids)
    return {
        "organization": dict(org) if org is not None else None,
        "summary": {
            "blocks_open": len(open_ids),
            "blocks": blocks,
            **logs,
            "pieces_ok": sum(p["status"] == "valide" for p in required),
            "pieces": len(required),
            "dues": await _amount_due(org_id),
        },
        "areas": await _areas(org_id, (org or {}).get("profile_code"), blocks),
        "todo": await todo(org_id, required, logs),
        "waiting": await waiting(org_id),
        "decisions": await decisions(org_id),
        "anomalies": await org_anomalies(org_id),
        "controls": [],
        "acting_authority": authorities.ACTING,
    }
