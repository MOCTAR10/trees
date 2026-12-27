"""Extended anomaly sweep for the Ministry (Loi 016/01, RDUE).

``TYPES`` lists what is looked for, ``LABELS`` gives the article behind it. Detection is derived at read time from the
existing operational tables; the review decision (acknowledge / dismiss) is
persisted in ``anomaly_reviews`` keyed by the ``(type, subject_key)`` pair.
"""

from __future__ import annotations

from datetime import UTC, date, datetime

from app.core import fr_format
from app.services import (
    compliance,
    controls,
    db,
    deadlines,
    felling_rules,
    links,
    mill,
    possibility,
    title_rules,
)

HARD = "hard"
WARNING = "warning"

#: ``anomaly_type -> severity``. Hard = illegal (Loi 016/01); warning = a
#: compliance gap the Ministry weighs during instruction.
TYPES: dict[str, str] = {
    "below_dme": HARD,
    "scan_sous_dme": WARNING,
    "felled_without_authorization": HARD,
    "abattage_hors_aac": HARD,
    "espece_reservee": HARD,
    "aac_fermee": HARD,
    "documents_expires": WARNING,
    "piece_non_verifiee": WARNING,
    "taxes_impayees": WARNING,
    "cites_sans_permis": WARNING,
    "transport_sans_bordereau": WARNING,
    "controle_non_conforme": HARD,
    "aac_ouverture_depassee": HARD,
    "convention_provisoire_echue": HARD,
    "aire_protegee": HARD,
    "zone_tampon_parc": WARNING,
    "diametre_hors_norme": WARNING,
    "possibilite_depassee": WARNING,
    "superficie_hors_limites": WARNING,
    "grume_non_evacuee": WARNING,
    "etat_annuel_non_transmis": WARNING,
    "etat_trimestriel_non_transmis": WARNING,
    "carnet_non_joint": WARNING,
    "rendement_matiere_anormal": WARNING,
    "suite_controle_en_retard": HARD,
}

LABELS: dict[str, str] = {
    "below_dme": "Arbre abattu sous le diamètre minimum (DME)",
    "scan_sous_dme": "Diamètre à vérifier : scan sous le minimum (DME)",
    "felled_without_authorization": "Abattage sans autorisation d'exploiter (art. 14)",
    "abattage_hors_aac": "Abattage hors assiette annuelle (AAC)",
    "espece_reservee": "Essence protégée abattue",
    "aac_fermee": "Exploitation dans une AAC fermée / non ouverte",
    "documents_expires": "Document requis expiré",
    "piece_non_verifiee": "Pièce à vérifier depuis plus de 30 jours (rappel interne)",
    "taxes_impayees": "Échéance fiscale impayée",
    "cites_sans_permis": "Essence CITES exportée sans permis",
    "transport_sans_bordereau": "Transport sans bordereau / feuille de route",
    "controle_non_conforme": "Contrôle terrain non conforme",
    "aac_ouverture_depassee": "AAC ouverte au-delà de 3 ans (loi 016/01, art. 48)",
    "convention_provisoire_echue": "Convention provisoire arrivée à son terme (art. 109)",
    "aire_protegee": "Abattage dans une aire protégée (art. 70)",
    "zone_tampon_parc": "Abattage à moins de 5 km d'un parc national (art. 77 et 78)",
    "diametre_hors_norme": "Arbre de plus de 2 m de diamètre abattu : règle à confirmer",
    "possibilite_depassee": "Volume coupé au-dessus de la possibilité de l'AAC : à vérifier",
    "superficie_hors_limites": "Superficie ou nombre d'arbres hors des limites des textes",
    "grume_non_evacuee": "Grume non évacuée 6 mois après la coupe (art. 134)",
    "etat_trimestriel_non_transmis": "État trimestriel non transmis (art. 136 et 230)",
    "carnet_non_joint": "Carnet de chantier de l'année non joint au 31 janvier (art. 133)",
    "etat_annuel_non_transmis": "État annuel non transmis au 31 mars (art. 50 et 137)",
    "rendement_matiere_anormal": "Sorties d'usine supérieures aux grumes reçues",
    "suite_controle_en_retard": "Suite d'un contrôle non exécutée à l'échéance",
}

REVIEW_STATUSES = ("ouverte", "traitee", "ecartee")


def _iso(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def _item(
    anomaly_type: str,
    subject_key: str,
    subject: str,
    detail: str,
    *,
    org_id: int | None = None,
    org_name: str | None = None,
    title_id: int | None = None,
    title_ref: str | None = None,
    aac_id: int | None = None,
    aac_label: str | None = None,
    detected_at=None,
) -> dict:
    return {
        "type": anomaly_type,
        "severity": HARD if anomaly_type in HARD_TYPES else WARNING,
        "label": LABELS.get(anomaly_type, anomaly_type),
        "subject_key": subject_key,
        "subject": subject,
        "detail": detail,
        "org_id": org_id,
        "org_name": org_name,
        "title_id": title_id,
        "title_ref": title_ref,
        "aac_id": aac_id,
        "aac_label": aac_label,
        "detected_at": _iso(detected_at),
    }


def _tree(row: dict) -> str:
    """The number of the tree; the registry code only when there is none."""
    number = row.get("painted_number")
    return f"Arbre n° {number}" if number else row["tree_code"]


HARD_TYPES = frozenset(t for t, sev in TYPES.items() if sev == HARD)


async def _cites_permit_holders() -> set[int]:
    rows = await db.fetch_all(
        "SELECT DISTINCT scope_id FROM legal_documents WHERE doc_type = 'permis_cites_export'"
        " AND status = 'valide' AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)"
    )
    return {r["scope_id"] for r in rows}


def _closed(tree: dict) -> str | None:
    """Why the AAC was not open the day the tree was cut (loi 016/01 art. 48)."""
    if tree.get("aac_status") in ("prepare", "soumis"):
        return "AAC pas encore autorisée"
    felled = tree.get("felled_at")
    if felled is None:
        return None
    closed, limit = tree.get("aac_closed_at"), deadlines.aac_deadline(tree.get("aac_opened_at"))
    day = felled.date()
    if tree.get("aac_status") == "ferme" and closed is not None and day > closed.date():
        return f"Coupé le {fr_format.fr_date(day)}, AAC fermée le {fr_format.fr_date(closed)}"
    if limit is not None and day > limit:
        return f"Coupé le {fr_format.fr_date(day)}, après la limite de 3 ans du {fr_format.fr_date(limit)}"
    return None


def _convention_ended(tree: dict) -> str | None:
    """Cut after the end of the provisional convention, the title having no other (art. 109)."""
    end, felled = tree.get("provisional_end"), tree.get("felled_at")
    if tree.get("title_status") != "provisoire" or end is None or felled is None:
        return None
    if felled.date() <= end:
        return None
    return f"Coupé le {fr_format.fr_date(felled)}, convention provisoire échue le {fr_format.fr_date(end)}"


def _dme_detail(tree: dict) -> str:
    detail = (
        f"DBH {fr_format.fr_num(tree['measured_dbh_cm'], 1)} cm"
        f" < DME {fr_format.fr_num(tree['dme_cm'], 1)} cm"
    )
    return f"{detail} ({tree['dme_source']})" if tree.get("dme_source") else detail


async def _felled_trees() -> list[dict]:
    """Trees cut against the rules shown to the agent before the cut."""
    trees = await felling_rules.felled()
    permits = await _cites_permit_holders()
    items: list[dict] = []
    for t in trees:
        found = []
        if "below_dme" in t["findings"]:
            found.append(("below_dme", _dme_detail(t)))
        if not t.get("authorised"):
            found.append(
                (
                    "felled_without_authorization",
                    "Aucune autorisation d'exploiter valable le jour de la coupe"
                    if t.get("aac_id")
                    else "Arbre abattu sans AAC enregistrée",
                )
            )
        if "outside_aac" in t["findings"]:
            found.append(("abattage_hors_aac", "Position hors de l'assiette de coupe"))
        if "reserved_species" in t["findings"]:
            found.append(("espece_reservee", t["species_scientific_name"]))
        if closed := _closed(t):
            found.append(("aac_fermee", closed))
        if ended := _convention_ended(t):
            found.append(("convention_provisoire_echue", ended))
        if over := felling_rules.oversize(t):
            found.append(("diametre_hors_norme", over))
        if (
            t.get("exported")
            and felling_rules.is_cites(t.get("species_scientific_name"))
            and t.get("org_id") not in permits
        ):
            found.append(
                (
                    "cites_sans_permis",
                    f"{t['species_scientific_name']} (CITES) dans un transport à l'exportation, sans permis valide",
                )
            )
        items.extend(
            _item(
                kind,
                t["tree_code"],
                _tree(t),
                detail,
                org_id=t.get("org_id"),
                org_name=t.get("org_name"),
                title_id=t.get("title_id"),
                title_ref=t.get("title_ref"),
                aac_id=t.get("aac_id"),
                aac_label=t.get("aac_label"),
                detected_at=t.get("felled_at"),
            )
            for kind, detail in found
        )
    return items


async def _scan_sous_dme() -> list[dict]:
    """The scan contradicts the inventory across the minimum diameter (art. 124)."""
    return [
        _item(
            "scan_sous_dme",
            t["tree_code"],
            _tree(t),
            felling_rules.scan_doubt(t),
            org_id=t.get("org_id"),
            org_name=t.get("org_name"),
            title_id=t.get("title_id"),
            title_ref=t.get("title_ref"),
            aac_id=t.get("aac_id"),
            aac_label=t.get("aac_label"),
            detected_at=t.get("scanned_at"),
        )
        for t in await felling_rules.doubtful()
    ]


async def _documents_expires() -> list[dict]:
    rows = await db.fetch_all(
        f"""
        SELECT ld.id, ld.doc_type, ld.status, ld.expires_at, ld.scope_type,
               dt.label AS doc_label, dt.authority, o.id AS org_id, o.name AS org_name
        FROM legal_documents ld
        LEFT JOIN document_types dt ON dt.code = ld.doc_type
        JOIN v_document_owner x ON x.document_id = ld.id
        LEFT JOIN organizations o ON o.id = x.org_id
        WHERE (ld.status = 'expire'
           OR (ld.status <> 'rejete' AND ld.expires_at IS NOT NULL
               AND ld.expires_at < CURRENT_DATE))
          AND NOT coalesce({links.FINISHED_STEP_SQL}, FALSE)
        ORDER BY ld.expires_at NULLS LAST LIMIT 200
        """
    )
    items: list[dict] = []
    for r in rows:
        label = r.get("doc_label") or r.get("doc_type") or "Document"
        detail = f"{label} — échéance {fr_format.fr_date(r.get('expires_at')) or 'inconnue'}"
        if r.get("authority"):
            detail += f" (autorité : {r['authority']})"
        item = _item(
            "documents_expires",
            f"document:{r['id']}",
            label,
            detail,
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            detected_at=r.get("expires_at"),
        )
        item["document"] = {
            "id": r.get("id"),
            "doc_type": r.get("doc_type"),
            "label": r.get("doc_label"),
            "status": r.get("status"),
            "expires_at": _iso(r.get("expires_at")),
        }
        items.append(item)
    return items


async def _pieces_non_verifiees() -> list[dict]:
    rows = await db.fetch_all(
        """
        SELECT ld.id, ld.doc_type, ld.status, ld.expires_at, ld.created_at,
               dt.label AS doc_label, dt.authority, o.id AS org_id, o.name AS org_name
        FROM legal_documents ld
        LEFT JOIN document_types dt ON dt.code = ld.doc_type
        JOIN v_document_owner x ON x.document_id = ld.id
        LEFT JOIN organizations o ON o.id = x.org_id
        WHERE ld.status = 'soumis'
          AND ld.created_at < CURRENT_DATE - INTERVAL '30 days'
        ORDER BY ld.created_at LIMIT 200
        """
    )
    items: list[dict] = []
    for r in rows:
        label = r.get("doc_label") or r.get("doc_type") or "Document"
        detail = (
            f"{label} — téléversée le {fr_format.fr_date(r.get('created_at')) or 'inconnue'}"
            " (non vérifiée)"
        )
        item = _item(
            "piece_non_verifiee",
            f"document:{r['id']}",
            label,
            detail,
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            detected_at=r.get("created_at"),
        )
        item["document"] = {
            "id": r.get("id"),
            "doc_type": r.get("doc_type"),
            "label": r.get("doc_label"),
            "status": r.get("status"),
            "expires_at": _iso(r.get("expires_at")),
            "proof_state": "non_verifiee",
        }
        items.append(item)
    return items


async def _taxes_impayees() -> list[dict]:
    rows = await db.fetch_all(
        """
        SELECT td.id, td.tax_type, td.period_year, td.due_at, td.amount_fcfa,
               td.org_id, o.name AS org_name
        FROM tax_dues td
        LEFT JOIN organizations o ON o.id = td.org_id
        WHERE td.receipt_id IS NULL
          AND td.due_at IS NOT NULL AND td.due_at < CURRENT_DATE
        ORDER BY td.due_at LIMIT 200
        """
    )
    return [
        _item(
            "taxes_impayees",
            f"due:{r['id']}",
            f"{fr_format.TAX_TYPE_LABEL.get(r.get('tax_type'), r.get('tax_type'))}"
            f" {r.get('period_year') or ''}".strip(),
            f"Échéance {fr_format.fr_date(r.get('due_at'))} — "
            f"{fr_format.fr_num(r.get('amount_fcfa') or 0)} FCFA sans quittance (art. 283)",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            detected_at=r.get("due_at"),
        )
        for r in rows
    ]


async def _transport_sans_bordereau() -> list[dict]:
    rows = await db.fetch_all(
        """
        SELECT tr.tree_code, tr.painted_number, tr.status, tr.felled_at, o.id AS org_id, o.name AS org_name
        FROM tree_registry tr
        LEFT JOIN users u ON u.id = tr.company_id
        LEFT JOIN organizations o ON o.id = u.organization_id
        WHERE tr.status IN ('transporte', 'receptionne', 'transforme')
          AND NOT EXISTS (
              SELECT 1 FROM transport_documents t
              WHERE t.tree_codes @> to_jsonb(tr.tree_code)
          )
        ORDER BY tr.felled_at DESC NULLS LAST LIMIT 200
        """
    )
    return [
        _item(
            "transport_sans_bordereau",
            r["tree_code"],
            _tree(r),
            f"Statut « {r.get('status')} » sans document de transport associé",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            detected_at=r.get("felled_at"),
        )
        for r in rows
    ]


async def _controle_non_conforme() -> list[dict]:
    rows = await db.fetch_all(
        """
        SELECT c.id, c.control_type, c.tree_code, tr.painted_number, c.notes, c.controlled_at,
               c.org_id, o.name AS org_name, c.aac_id, b.label AS aac_label
        FROM field_controls c
        LEFT JOIN tree_registry tr ON tr.tree_code = c.tree_code
        LEFT JOIN organizations o ON o.id = c.org_id
        LEFT JOIN annual_cut_blocks b ON b.id = c.aac_id
        WHERE c.result = 'non_conforme'
        ORDER BY c.controlled_at DESC LIMIT 200
        """
    )
    return [
        _item(
            "controle_non_conforme",
            f"control-{r['id']}",
            (_tree(r) if r.get("tree_code") else None)
            or r.get("aac_label")
            or f"Contrôle {r['id']}",
            f"{fr_format.CONTROL_TYPE_LABEL.get(r['control_type'], r['control_type'])} — {r.get('notes') or 'non conforme'}",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            aac_id=r.get("aac_id"),
            aac_label=r.get("aac_label"),
            detected_at=r.get("controlled_at"),
        )
        for r in rows
    ]


async def _aac_ouverture_depassee() -> list[dict]:
    return [
        _item(
            "aac_ouverture_depassee",
            f"aac:{r['id']}",
            r["label"],
            f"Ouverte le {fr_format.fr_date(r['opened_at'])} · limite {fr_format.fr_date(r['deadline'])}",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            title_id=r["title_id"],
            title_ref=r["title_ref"],
            aac_id=r["id"],
            aac_label=r["label"],
            detected_at=r["deadline"],
        )
        for r in await deadlines.aac_open_too_long()
        if r["overdue"]
    ]


async def _convention_provisoire_echue() -> list[dict]:
    """Titles still resting on a provisional convention whose term has passed."""
    rows = await db.fetch_all(
        f"""
        SELECT * FROM (
            SELECT t.id, t.title_type, t.reference, t.holder_org_id AS org_id, o.name AS org_name,
                   {compliance.PROVISIONAL_END_SQL} AS ended_at
            FROM forest_titles t LEFT JOIN organizations o ON o.id = t.holder_org_id
            WHERE t.status = 'provisoire') x
        WHERE ended_at < CURRENT_DATE
        """
    )
    return [
        _item(
            "convention_provisoire_echue",
            f"title:{r['id']}",
            f"{r['title_type']} {r['reference'] or r['id']}",
            f"Terme atteint le {fr_format.fr_date(r['ended_at'])} : aucune convention définitive vérifiée",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            title_id=r["id"],
            title_ref=r["reference"],
            detected_at=r["ended_at"],
        )
        for r in rows
    ]


#: Areas of loi 016/01 art. 70 among the designations of the map layer.
_PROTECTED = "(national park|parc national|r[ée]serve|sanctua|domaine de chasse|hunting)"
_NOT_PROTECTED = "(ramsar|biosph|heritage|patrimoine)"
_PARK = "(national park|parc national)"
#: Buffer around a national park (loi 016/01 art. 78, arrêté 118/2004).
PARK_BUFFER_M = 5000


async def _aires_protegees() -> list[dict]:
    """Trees cut in a protected area, or in the buffer of a national park."""
    rows = await db.fetch_all(
        """
        WITH areas AS (
            SELECT name, geom, coalesce(attrs->>'desig', '') || ' ' || coalesce(name, '') AS kind
            FROM gfw_features WHERE layer = 'protected_areas')
        SELECT r.tree_code, r.painted_number, r.felled_at, r.aac_id, b.label AS aac_label,
               t.id AS title_id, t.reference AS title_ref, o.id AS org_id, o.name AS org_name,
               z.name AS area, z.inside, z.distance_m
        FROM tree_registry r
        LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
        LEFT JOIN management_units m ON m.id = b.ufa_id
        LEFT JOIN forest_titles t ON t.id = m.title_id
        LEFT JOIN users u ON u.id = r.company_id
        LEFT JOIN organizations o ON o.id = COALESCE(t.holder_org_id, u.organization_id)
        JOIN LATERAL (
            SELECT a.name, ST_Covers(a.geom, p.point) AS inside,
                   ST_Distance(a.geom::geography, p.point::geography) AS distance_m
            FROM areas a, LATERAL (SELECT COALESCE(r.stump_geom, r.geom) AS point) p
            WHERE a.geom && ST_Expand(p.point, 0.06) AND a.kind ~* $1 AND a.kind !~* $2
              AND (ST_Covers(a.geom, p.point) OR (a.kind ~* $3
                   AND ST_DWithin(a.geom::geography, p.point::geography, $4)))
            ORDER BY 2 DESC, 3 LIMIT 1) z ON TRUE
        WHERE r.status IN ('abattu', 'transporte', 'receptionne', 'transforme')
        ORDER BY r.felled_at DESC NULLS LAST LIMIT 500
        """,
        _PROTECTED,
        _NOT_PROTECTED,
        _PARK,
        PARK_BUFFER_M,
    )
    return [
        _item(
            "aire_protegee" if r["inside"] else "zone_tampon_parc",
            r["tree_code"],
            _tree(r),
            r["area"] or "Aire protégée"
            if r["inside"]
            else f"À {fr_format.fr_num(r['distance_m'] / 1000, 1)} km de {r['area']} :"
            " l'exploitation y suit un cahier de clauses particulières (arrêté 118/2004)",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            title_id=r["title_id"],
            title_ref=r["title_ref"],
            aac_id=r["aac_id"],
            aac_label=r["aac_label"],
            detected_at=r["felled_at"],
        )
        for r in rows
    ]


async def _possibilite_depassee() -> list[dict]:
    return [
        _item(
            "possibilite_depassee",
            f"possibilite:{b['aac_id']}",
            b["label"],
            f"{fr_format.fr_num(b['total_m3'])} m³ estimés pour une possibilité de"
            f" {fr_format.fr_num(b['possibility_m3'])} m³ (+{fr_format.fr_num(b['gap_pct'], 1)} %)."
            " Volumes estimés d'après le diamètre (décret 689/2004, art. 65 et 66)",
            org_id=b["org_id"],
            org_name=b["org_name"],
            title_id=b["title_id"],
            title_ref=b["title_ref"],
            aac_id=b["aac_id"],
            aac_label=b["label"],
            detected_at=b["last_at"],
        )
        for b in await possibility.by_aac()
        if b["to_check"]
    ]


async def _superficie_hors_limites() -> list[dict]:
    titles = [
        _item(
            "superficie_hors_limites",
            f"superficie:{t['id']}",
            f"{t['title_type']} {t['reference'] or t['id']}",
            " ; ".join(t["findings"]),
            org_id=t["org_id"],
            org_name=t["org_name"],
            title_id=t["id"],
            title_ref=t["reference"],
            detected_at=t["created_at"],
        )
        for t in await title_rules.irregular_titles()
    ]
    return titles + [
        _item(
            "superficie_hors_limites",
            f"superficie-aac:{a['id']}",
            a["label"],
            a["finding"],
            org_id=a["org_id"],
            org_name=a["org_name"],
            title_id=a["title_id"],
            title_ref=a["title_ref"],
            aac_id=a["id"],
            aac_label=a["label"],
            detected_at=a["created_at"],
        )
        for a in await title_rules.irregular_aacs()
    ]


async def _grumes_non_evacuees() -> list[dict]:
    rows = await db.fetch_all(
        """
        SELECT r.tree_code, r.painted_number, r.felled_at, r.aac_id, b.label AS aac_label,
               t.id AS title_id, t.reference AS title_ref, o.id AS org_id, o.name AS org_name
        FROM tree_registry r
        LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
        LEFT JOIN management_units m ON m.id = b.ufa_id
        LEFT JOIN forest_titles t ON t.id = m.title_id
        LEFT JOIN users u ON u.id = r.company_id
        LEFT JOIN organizations o ON o.id = COALESCE(t.holder_org_id, u.organization_id)
        WHERE r.status = 'abattu' AND r.abandon_code IS NULL
          AND r.felled_at < CURRENT_DATE - interval '6 months'
        ORDER BY r.felled_at LIMIT 500
        """
    )
    return [
        _item(
            "grume_non_evacuee",
            r["tree_code"],
            _tree(r),
            f"Abattu le {fr_format.fr_date(r['felled_at'])}, sans transport ni abandon motivé",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            title_id=r["title_id"],
            title_ref=r["title_ref"],
            aac_id=r["aac_id"],
            aac_label=r["aac_label"],
            detected_at=r["felled_at"],
        )
        for r in rows
    ]


async def _etat_trimestriel_non_transmis() -> list[dict]:
    return [
        _item(
            "etat_trimestriel_non_transmis",
            f"trimestre:{r['org_id']}:{r['year']}-{r['quarter']}",
            f"État du {r['quarter']}e trimestre {r['year']}",
            f"Échéance dépassée : {fr_format.fr_date(r['due'])}",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            detected_at=r["due"],
        )
        for r in await deadlines.quarters_missing()
        if r["overdue"]
    ]


async def _carnet_non_joint() -> list[dict]:
    return [
        _item(
            "carnet_non_joint",
            f"carnet:{r['org_id']}:{r['year']}",
            f"Carnet de chantier {r['year']}",
            f"À déposer à l'Inspection Provinciale avant le {fr_format.fr_date(r['due'])} :"
            " aucun exemplaire joint",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            detected_at=r["due"],
        )
        for r in await deadlines.logbooks_missing()
        if r["overdue"]
    ]


async def _etat_annuel_non_transmis() -> list[dict]:
    return [
        _item(
            "etat_annuel_non_transmis",
            f"etat:{r['org_id']}:{r['year']}",
            f"État annuel {r['year']}",
            f"Échéance dépassée : {fr_format.fr_date(r['due'])}",
            org_id=r.get("org_id"),
            org_name=r.get("org_name"),
            detected_at=r["due"],
        )
        for r in await deadlines.statements_missing()
        if r["overdue"]
    ]


async def _rendement_matiere_anormal() -> list[dict]:
    items = []
    for r in await mill.yield_alerts():
        received = fr_format.fr_num(r["input_m3"], 1)
        produced = fr_format.fr_num(r["output_m3"], 1)
        ratio = f" ({fr_format.fr_num(r['yield_pct'], 1)} %)" if r["yield_pct"] is not None else ""
        items.append(
            _item(
                "rendement_matiere_anormal",
                f"usine:{r['org_id']}:{r['year']}",
                f"Registre de transformation {r['year']}",
                f"{produced} m³ produits pour {received} m³ reçus{ratio}",
                org_id=r.get("org_id"),
                org_name=r.get("org_name"),
                detected_at=r.get("last_at"),
            )
        )
    return items


async def _suite_controle_en_retard() -> list[dict]:
    return [
        _item(
            "suite_controle_en_retard",
            f"suite:{f['id']}",
            f"{f['label']}"
            + (f" · {fr_format.pv_label(f['pv_reference'])}" if f.get("pv_reference") else ""),
            f"Échéance {fr_format.fr_date(f['due_at'])}"
            + (f" — {fr_format.fr_num(f['amount_fcfa'])} FCFA" if f.get("amount_fcfa") else ""),
            org_id=f["org_id"],
            org_name=f["org_name"],
            detected_at=f["due_at"],
        )
        for f in await controls.open_followups()
        if f["display_status"] == "en_retard"
    ]


_DETECTORS = (
    _felled_trees,
    _scan_sous_dme,
    _documents_expires,
    _pieces_non_verifiees,
    _taxes_impayees,
    _transport_sans_bordereau,
    _controle_non_conforme,
    _aac_ouverture_depassee,
    _convention_provisoire_echue,
    _aires_protegees,
    _possibilite_depassee,
    _superficie_hors_limites,
    _grumes_non_evacuees,
    _etat_trimestriel_non_transmis,
    _carnet_non_joint,
    _etat_annuel_non_transmis,
    _rendement_matiere_anormal,
    _suite_controle_en_retard,
)


async def reviews_map() -> dict[tuple[str, str], dict]:
    rows = await db.fetch_all(
        "SELECT anomaly_type, subject_key, status, decision_motif, reviewed_at FROM anomaly_reviews"
    )
    return {
        (r["anomaly_type"], r["subject_key"]): {
            "status": r["status"],
            "decision_motif": r.get("decision_motif"),
            "reviewed_at": _iso(r.get("reviewed_at")),
        }
        for r in rows
    }


async def collect(
    anomaly_type: str | None = None,
    severity: str | None = None,
    review: str | None = None,
) -> list[dict]:
    """Run every detector and merge the persisted review decisions."""
    items: list[dict] = []
    for detector in _DETECTORS:
        items.extend(await detector())

    reviews = await reviews_map()
    for item in items:
        rev = reviews.get((item["type"], item["subject_key"]))
        item["review_status"] = rev["status"] if rev else "ouverte"
        item["review_motif"] = rev["decision_motif"] if rev else None
        item["reviewed_at"] = rev["reviewed_at"] if rev else None

    if anomaly_type:
        items = [i for i in items if i["type"] == anomaly_type]
    if severity:
        items = [i for i in items if i["severity"] == severity]
    if review and review != "all":
        items = [i for i in items if i["review_status"] == review]
    return items


def summarise(items: list[dict]) -> dict:
    by_type: dict[str, dict] = {}
    for item in items:
        slot = by_type.setdefault(
            item["type"],
            {
                "type": item["type"],
                "label": item["label"],
                "severity": item["severity"],
                "count": 0,
                "ouvertes": 0,
            },
        )
        slot["count"] += 1
        if item["review_status"] == "ouverte":
            slot["ouvertes"] += 1
    ordered = sorted(by_type.values(), key=lambda e: (e["severity"] != HARD, -e["count"]))
    return {
        "total": len(items),
        "hard": sum(1 for i in items if i["severity"] == HARD),
        "warning": sum(1 for i in items if i["severity"] == WARNING),
        "ouvertes": sum(1 for i in items if i["review_status"] == "ouverte"),
        "by_type": ordered,
    }


async def record_review(
    anomaly_type: str,
    subject_key: str,
    status: str,
    motif: str | None,
    user_id: int | None,
    *,
    title_id: int | None = None,
    aac_id: int | None = None,
    org_id: int | None = None,
) -> dict:
    """Upsert the Ministry decision for one detected anomaly."""
    row = await db.fetch_one(
        """
        INSERT INTO anomaly_reviews
            (anomaly_type, subject_key, title_id, aac_id, org_id,
             status, decision_motif, reviewed_by, reviewed_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
        ON CONFLICT (anomaly_type, subject_key) DO UPDATE SET
            status = EXCLUDED.status,
            decision_motif = EXCLUDED.decision_motif,
            reviewed_by = EXCLUDED.reviewed_by,
            reviewed_at = now(),
            title_id = COALESCE(EXCLUDED.title_id, anomaly_reviews.title_id),
            aac_id = COALESCE(EXCLUDED.aac_id, anomaly_reviews.aac_id),
            org_id = COALESCE(EXCLUDED.org_id, anomaly_reviews.org_id)
        RETURNING anomaly_type, subject_key, status, decision_motif, reviewed_at
        """,
        anomaly_type,
        subject_key,
        title_id,
        aac_id,
        org_id,
        status,
        motif,
        user_id,
    )
    return dict(row)
