"""One decision page for every Ministry queue: facts, automatic checks, items,
then compliant / not compliant (reason required) dispatched to the domain's own
rules. The application issues nothing: the Ministry verifies the document the
company uploaded (``services/proofs.py``).

Checks use three levels, as on the Ministry guide: ``ok`` (✓), ``ko`` (✗,
illicit or blocking) and ``warn`` (!, the authority decides).
"""

from datetime import date, datetime

from fastapi import HTTPException

from app.core import fr_format
from app.services import (
    certifications_register,
    compliance,
    conventions,
    db,
    documents_register,
    links,
    ministry,
    proofs,
    studies,
    title_rules,
)

#: Readable labels for compliance codes (Loi 016/01 · RDUE).
CODE_LABELS = {
    "document": "Pièce non valide",
    "tax": "Taxe impayée (art. 283)",
}


SCOPE_LABELS = {
    "company": "Organisation",
    "title": "Titre forestier",
    "ufa": "UFA",
    "aac": "AAC",
    "product": "Produit",
    "social": "Volet social",
}


def _label(code: str | None) -> str:
    return CODE_LABELS.get(code or "", code or "")


async def _doc_labels() -> dict[str, str]:
    rows = await db.fetch_all("SELECT code, label FROM document_types")
    return {r["code"]: r["label"] for r in rows}


def _warning_detail(w: dict, docs: dict[str, str]) -> str:
    if w.get("doc_type"):
        return docs.get(w["doc_type"], w["doc_type"])
    if w.get("tax_type"):
        tax = fr_format.TAX_TYPE_LABEL.get(w["tax_type"], w["tax_type"])
        return f"{tax} {w.get('period_year') or ''}".strip()
    return w.get("tree_code") or w.get("status") or ""


def _check(level: str, label: str) -> dict:
    return {"level": level, "label": label}


def _fact(label: str, value) -> dict | None:
    if value is None or value == "":
        return None
    if isinstance(value, (date, datetime)):
        return {"label": label, "value": fr_format.fr_date(value)}
    if isinstance(value, float):
        return {"label": label, "value": fr_format.fr_num(value, 1)}
    return {"label": label, "value": str(value)}


def _facts(*pairs) -> list[dict]:
    return [f for f in (_fact(label, value) for label, value in pairs) if f]


def _expired(value) -> bool:
    return isinstance(value, date) and value < date.today()


async def _base(kind: str, item_id: int) -> dict:
    rows = await ministry.inbox_items(kind)
    for row in rows:
        if row["id"] == item_id:
            return row
    raise HTTPException(status_code=404, detail="Dossier introuvable ou déjà traité")


async def _document(item_id: int) -> tuple[list, list, list]:
    d = await db.fetch_one(
        "SELECT ld.*, dt.label AS type_label, dt.legal_ref, coalesce(b.label, u.label) AS place_label,"
        " t.title_type || ' · ' || coalesce(t.reference, 'n° ' || t.id) AS title_label"
        " FROM legal_documents ld"
        " LEFT JOIN document_types dt ON dt.code = ld.doc_type"
        " LEFT JOIN v_document_owner x ON x.document_id = ld.id"
        " LEFT JOIN forest_titles t ON t.id = x.title_id"
        " LEFT JOIN annual_cut_blocks b ON ld.scope_type = 'aac' AND b.id = ld.scope_id"
        " LEFT JOIN management_units u ON ld.scope_type = 'ufa' AND u.id = ld.scope_id"
        " WHERE ld.id = $1",
        item_id,
    )
    facts = _facts(
        ("Pièce", d.get("type_label") or d["doc_type"]),
        ("Référence", d.get("reference")),
        ("Portée", None if d.get("title_label") else SCOPE_LABELS.get(d["scope_type"])),
        ("Titre", d.get("title_label")),
        ("UFA" if d["scope_type"] == "ufa" else "AAC", d.get("place_label")),
        ("Délivrée le", d.get("issued_at")),
        ("Expire le", d.get("expires_at")),
        ("Base légale", d.get("legal_ref")),
    )
    checks = [
        _check("ko", "Pièce déjà expirée")
        if _expired(d.get("expires_at"))
        else _check("ok", "Validité en cours")
        if d.get("expires_at")
        else _check("warn", "Date d'expiration non renseignée"),
    ]
    return facts, checks, []


async def _authorization(item_id: int) -> tuple[list, list, list]:
    a = await db.fetch_one(
        "SELECT a.*, b.label AS aac_label, b.status AS aac_status, t.status AS title_status,"
        " t.reference AS title_reference FROM aac_authorizations a"
        " JOIN annual_cut_blocks b ON b.id = a.aac_id"
        " JOIN management_units u ON u.id = b.ufa_id JOIN forest_titles t ON t.id = u.title_id"
        " WHERE a.id = $1",
        item_id,
    )
    facts = _facts(
        ("Autorisation", fr_format.authorization_label(a["authorization_type"])),
        ("AAC", f"{a['aac_label']} ({a['aac_status']})"),
        ("Titre", a.get("title_reference")),
        ("Référence", a.get("reference")),
        ("Délivrée le", a.get("issued_at")),
        ("Valable du", a.get("valid_from")),
        ("Valable jusqu'au", a.get("valid_to")),
    )
    checks = [
        _check("ok", "Titre actif")
        if a["title_status"] == "actif"
        else _check("warn", f"Titre {a['title_status']}"),
        _check("ko", "Validité déjà dépassée")
        if _expired(a.get("valid_to"))
        else _check("ok", "Dates de validité indiquées")
        if a.get("valid_from") and a.get("valid_to")
        else _check("warn", "Dates de validité à lire sur l'autorisation : non renseignées"),
        _check("ok", "Plan déposé")
        if a.get("plan_document_id")
        else _check("warn", "Plan non joint"),
    ]
    return facts, checks, []


async def _pao(item_id: int) -> tuple[list, list, list]:
    b = await db.fetch_one(
        "SELECT b.*, u.label AS ufa_label, t.status AS title_status, t.reference AS title_reference,"
        " t.surface_ha AS title_ha,"
        " (SELECT count(*) FROM ufa_dme d WHERE d.ufa_id = b.ufa_id) AS dme_rows,"
        " (SELECT count(*) FROM tree_registry r WHERE r.aac_id = b.id) AS stems"
        " FROM annual_cut_blocks b JOIN management_units u ON u.id = b.ufa_id"
        " JOIN forest_titles t ON t.id = u.title_id WHERE b.id = $1",
        item_id,
    )
    facts = _facts(
        ("AAC", b["label"]),
        ("UFA", b["ufa_label"]),
        ("Titre", b.get("title_reference")),
        ("Référence PAO", b.get("pao_reference")),
        ("Campagne", b.get("campaign_year")),
        ("Surface (ha)", b.get("surface_ha")),
        ("Possibilité (m³)", b.get("possibility_m3")),
        ("Tiges inventoriées", b.get("stems")),
    )
    checks = [
        _check("ok", "Titre actif")
        if b["title_status"] == "actif"
        else _check("warn", f"Titre {b['title_status']}"),
        _check("ok", "Limites cartographiées")
        if b.get("geom") is not None
        else _check("ko", "AAC sans polygone"),
        _check("ok", "DME fixés pour l'UFA")
        if b.get("dme_rows")
        else _check("ok", "DME administratifs applicables (arrêté n° 000117/2004)"),
    ]
    too_wide = title_rules.aac_finding(b["title_status"], b.get("title_ha"), b.get("surface_ha"))
    if too_wide:
        checks.append(_check("warn", too_wide))
    return facts, checks, []


_STUDY_BASIS = {
    "ppf": "Loi 016/01 (article à confirmer par le Ministère)",
    "eie": "Loi 007/2014",
}


async def _study(item_id: int) -> tuple[list, list, list]:
    s = await db.fetch_one(
        "SELECT s.*, t.reference AS title_reference, t.status AS title_status FROM environmental_studies s"
        " JOIN forest_titles t ON t.id = s.title_id WHERE s.id = $1",
        item_id,
    )
    facts = _facts(
        ("Étude", (s["study_type"] or "").upper()),
        ("Titre", s.get("title_reference")),
        ("Référence", s.get("reference")),
        ("Réalisée le", s.get("conducted_at")),
        ("Valide jusqu'au", s.get("valid_to")),
        ("Base légale", _STUDY_BASIS.get(s["study_type"])),
    )
    checks = [
        _check("ko", "Validité déjà dépassée")
        if _expired(s.get("valid_to"))
        else _check("ok", "Validité en cours")
    ]
    return facts, checks, []


async def _certification(item_id: int) -> tuple[list, list, list]:
    c = await db.fetch_one(
        "SELECT c.*, t.surface_ha AS title_surface_ha,"
        " t.title_type || ' · ' || coalesce(t.reference, 'n° ' || t.id) AS title_label"
        " FROM certifications c LEFT JOIN forest_titles t ON t.id = c.title_id WHERE c.id = $1",
        item_id,
    )
    facts = _facts(
        ("Référentiel", fr_format.CERT_SCHEME_LABEL.get(c["scheme"], c["scheme"])),
        ("Type", fr_format.CERT_TYPE_LABEL.get(c["cert_type"], c["cert_type"])),
        ("Certificat", c.get("certificate_ref")),
        ("Titre", c.get("title_label")),
        ("Surface certifiée (ha)", c.get("surface_ha")),
        ("Surface du titre (ha)", c.get("title_surface_ha")),
        ("Valable à partir du", c.get("valid_from")),
        ("Valable jusqu'au", c.get("valid_to")),
    )
    starts, ends = c.get("valid_from"), c.get("valid_to")
    if _expired(ends):
        validity = _check("ko", "Certificat expiré")
    elif starts and starts > date.today():
        validity = _check("warn", f"Valable seulement à partir du {fr_format.fr_date(starts)}")
    elif ends:
        validity = _check("ok", "Validité en cours")
    else:
        validity = _check("warn", "Fin de validité non renseignée")
    checks = [validity]
    if not c.get("certificate_ref"):
        checks.append(_check("warn", "Numéro de certificat non renseigné"))
    if c["cert_type"] == "gestion_durable" and not c.get("title_id"):
        checks.append(_check("warn", "Titre forestier couvert non précisé"))
    certified, granted = c.get("surface_ha"), c.get("title_surface_ha")
    if certified and granted:
        checks.append(
            _check("warn", "Surface certifiée supérieure à celle du titre")
            if certified > granted
            else _check("ok", "Surface certifiée dans les limites du titre")
        )
    return facts, checks, []


async def _tax(item_id: int) -> tuple[list, list, list]:
    r = await db.fetch_one(
        "SELECT r.*, d.amount_fcfa AS due_amount_fcfa, d.due_at AS claimed_for,"
        " t.reference AS title_reference FROM tax_receipts r"
        " LEFT JOIN tax_dues d ON d.id = r.due_id"
        " LEFT JOIN forest_titles t ON t.id = r.title_id WHERE r.id = $1",
        item_id,
    )
    claimed, paid = r.get("due_amount_fcfa"), r.get("amount_fcfa") or 0
    facts = _facts(
        ("Taxe", fr_format.TAX_TYPE_LABEL.get(r["tax_type"], r["tax_type"])),
        ("Année", r.get("period_year")),
        ("Titre", r.get("title_reference")),
        ("Quittance", r.get("receipt_ref")),
        ("Montant de la quittance (FCFA)", fr_format.fr_num(paid)),
        ("Montant réclamé (FCFA)", fr_format.fr_num(claimed) if claimed else None),
        ("Payée le", r.get("paid_at")),
        ("Échéance", r.get("claimed_for")),
    )
    checks = []
    if claimed:
        checks.append(
            _check("ok", "Montant de la quittance égal au montant réclamé")
            if round(paid) == round(claimed)
            else _check("warn", "Montant de la quittance différent du montant réclamé")
        )
    else:
        checks.append(_check("warn", "Aucune échéance notée pour cette taxe"))
    if r.get("claimed_for") and r.get("paid_at"):
        checks.append(
            _check("warn", "Payée après l'échéance (art. 283)")
            if r["paid_at"] > r["claimed_for"]
            else _check("ok", "Payée dans les délais")
        )
    return facts, checks, []


async def _agreement(item_id: int) -> tuple[list, list, list]:
    a = await db.fetch_one(
        "SELECT a.*, t.reference AS title_reference, c.name AS community_name"
        " FROM community_agreements a JOIN forest_titles t ON t.id = a.title_id"
        " LEFT JOIN organizations c ON c.id = a.community_org_id WHERE a.id = $1",
        item_id,
    )
    facts = _facts(
        ("Communauté", a.get("community_name")),
        ("Titre", a.get("title_reference")),
        ("Référence", a.get("ccc_ref")),
        ("Signée le", a.get("ccc_signed_at")),
        ("Contribution écrite dans la convention (FCFA/m³)", a.get("fdl_rate_fcfa_m3")),
        ("Volume annuel (m³)", a.get("annual_volume_m3")),
    )
    checks = [
        _check("ok", "Date de signature indiquée")
        if a.get("ccc_signed_at")
        else _check("warn", "Date de signature non renseignée"),
        _check("ok", "Contribution indiquée")
        if a.get("fdl_rate_fcfa_m3")
        else _check("warn", "Contribution à lire dans la convention"),
    ]
    return facts, checks, []


_FC_BY_CONVENTION = (
    "Une forêt communautaire est attribuée par sa convention de gestion : son statut change quand"
    " la convention téléversée est vérifiée (arrêté 0004/2020)"
)

#: What the Ministry reads on the act before it confirms a title.
_GRANT_FIELDS = [
    {"key": "reference", "label": "Numéro de l'acte d'attribution", "type": "text"},
    {"key": "issued_at", "label": "Date de l'acte", "type": "date"},
]
TITLE_FIELDS = {
    "CFAD": [
        {"key": "valid_from", "label": "Début de l'exploration", "type": "date"},
        {"key": "valid_to", "label": "Fin de l'exploration (12 mois au plus)", "type": "date"},
    ],
    "PFA": _GRANT_FIELDS,
    "PGG": _GRANT_FIELDS,
    "FC": [],
}


async def _title(item_id: int) -> tuple[list, list, list]:
    t = dict(
        await db.fetch_one(
            f"SELECT x.*, t.zone FROM ({title_rules.TITLE_SQL}) x"
            " JOIN forest_titles t ON t.id = x.id WHERE x.id = $1",
            item_id,
        )
    )
    facts = _facts(
        ("Titre", t["title_type"]),
        ("Référence", t.get("reference")),
        ("Surface (ha)", t.get("surface_ha")),
        ("Domaine", t.get("zone")),
    )
    warnings = await compliance.assess_org_warnings(t.get("org_id"))
    docs = await _doc_labels()
    checks = [
        _check("warn", f"{_label(w['kind'])} · {_warning_detail(w, docs)}".rstrip(" ·"))
        for w in warnings
    ]
    if not checks:
        checks.append(_check("ok", "Pièces et taxes de l'organisation à jour"))
    findings = title_rules.area_findings(t)
    checks.extend(_check("warn", f) for f in findings)
    if not findings and t["title_type"] in ("CFAD", "PFA") and t.get("surface_ha"):
        checks.append(_check("ok", "Superficie dans les limites de la loi"))
    if title_rules.GRANTS[t["title_type"]] is None:
        checks.append(_check("ko", _FC_BY_CONVENTION))
    facts.append({"label": "Base légale", "value": title_rules.LEGAL_BASIS[t["title_type"]]})
    return facts, checks, []


async def _followup(item_id: int) -> tuple[list, list, list]:
    from app.services import controls

    f = await controls.get_followup(item_id)
    facts = _facts(
        ("Suite", f["label"]),
        ("PV", f.get("pv_reference")),
        ("Montant (FCFA)", fr_format.fr_num(f["amount_fcfa"]) if f.get("amount_fcfa") else None),
        ("Échéance", f.get("due_at")),
        ("Notifiée le", f.get("created_at")),
        ("Constat", f.get("notes")),
        ("Contestation", f.get("reply")),
    )
    checks = [
        _check("warn", "L'organisation conteste la suite : accepter l'annule, rejeter la maintient")
    ]
    return facts, checks, []


_DETAIL = {
    "documents": _document,
    "authorizations": _authorization,
    "pao": _pao,
    "studies": _study,
    "certifications": _certification,
    "taxes": _tax,
    "agreements": _agreement,
    "titles": _title,
    "followups": _followup,
}

#: Text the Ministry verifies each queue against (documents carry their own).
LEGAL_BASIS = {
    "authorizations": "Loi 016/01 art. 14 et 121",
    "pao": "Loi 016/01 art. 45 et 121",
    "taxes": "Loi 016/01 art. 283 · loi de finances de l'année",
    "agreements": "Loi 016/01 art. 251",
    "followups": "Loi 016/01 art. 15",
}

#: Label of the favourable outcome: a verification, never a delivery.
APPROVE_LABEL = dict.fromkeys(_DETAIL, "Conforme") | {"followups": "Accepter la contestation"}


#: Queues whose files keep their page once verified, with the result they received.
_VERIFIED = {
    "documents": documents_register.verified,
    "certifications": certifications_register.verified,
}


async def detail(kind: str, item_id: int) -> dict:
    if kind not in _DETAIL:
        raise HTTPException(status_code=404, detail="Type de dossier inconnu")
    base = await _VERIFIED[kind](item_id) if kind in _VERIFIED else None
    decided = base is not None
    if base is None:
        base = await _base(kind, item_id)
    facts, checks, items = await _DETAIL[kind](item_id)
    proof = None
    record_type, record_id = proofs.QUEUE_RECORD.get(kind), item_id
    if record_type:
        files = await proofs.list_files(record_type, record_id)
        attached = any(f["superseded_at"] is None for f in files)
        checks.insert(
            0,
            _check("ok", "Document joint")
            if attached
            else _check("ko", "Aucun document joint : vérification impossible"),
        )
        proof = {"record_type": record_type, "record_id": record_id, "files": files}
    linked = None
    if kind in links.QUEUE_PIECE:
        linked = await links.for_record(links.QUEUE_PIECE[kind], item_id)
    if linked and linked["requires"]:
        unmet = sum(not r["satisfied"] for r in linked["requires"])
        checks.append(
            _check("warn", f"Documents liés à régulariser : {unmet}")
            if unmet
            else _check("ok", "Documents liés en règle")
        )
    if kind == "documents" and not decided:
        try:
            await conventions.check(item_id)
            await studies.check(item_id)
        except HTTPException as refused:
            checks.append(_check("ko", refused.detail))
    fields = []
    if kind == "titles":
        row = await db.fetch_one("SELECT title_type FROM forest_titles WHERE id = $1", item_id)
        fields = TITLE_FIELDS[row["title_type"]]
    if kind in LEGAL_BASIS:
        facts.append({"label": "Base légale", "value": LEGAL_BASIS[kind]})
    return {
        **base,
        "proof": proof,
        "links": linked,
        "facts": facts,
        "checks": checks,
        "items": items,
        "fields": fields,
        "approve_label": APPROVE_LABEL[kind],
        "can_complement": kind == "documents",
        "blocking": not decided and any(c["level"] == "ko" for c in checks),
    }


async def decide(
    kind: str,
    item_id: int,
    approve: bool,
    motif: str | None,
    admin: dict,
    complement: bool = False,
    act: dict | None = None,
) -> dict:
    """Apply the decision through the domain endpoint (its rules, its checks)."""
    from app.api import certifications, community, controls, documents, taxes, titles

    motif = (motif or "").strip() or None
    if complement and kind != "documents":
        raise HTTPException(status_code=400, detail="Complément uniquement pour les pièces")
    if not approve and not motif:
        raise HTTPException(status_code=400, detail="Motif obligatoire pour rejeter")
    await _base(kind, item_id)
    if kind == "documents":
        status = "complement" if complement else "valide" if approve else "rejete"
        body = documents.VerificationIn(status=status, notes=motif)
        return await documents.verify(item_id, body, admin=admin)
    if kind == "authorizations":
        body = titles.AuthorizationDecisionIn(
            decision="delivre" if approve else "rejete", motif=motif
        )
        return await titles.decide_authorization(item_id, body, admin=admin)
    if kind == "pao":
        body = titles.AacActionIn(action="autoriser" if approve else "rejeter", motif=motif)
        return await titles.act_on_aac(item_id, body, user=admin)
    if kind == "studies":
        row = await db.fetch_one(
            "SELECT title_id FROM environmental_studies WHERE id = $1", item_id
        )
        body = titles.StudyDecisionIn(decision="valide" if approve else "rejete", motif=motif)
        return await titles.decide_study(row["title_id"], item_id, body, admin=admin)
    if kind == "certifications":
        body = certifications.CertificationDecisionIn(
            decision="actif" if approve else "rejete", decision_motif=motif
        )
        return await certifications.decide_certification(item_id, body, admin=admin)
    if kind == "taxes":
        body = taxes.TaxStatusIn(status="paye" if approve else "non_conforme", motif=motif)
        return await taxes.verify_receipt(item_id, body, admin=admin)
    if kind == "agreements":
        body = community.AgreementDecisionIn(status="actif" if approve else "rejete", motif=motif)
        return await community.decide_agreement(item_id, body, admin=admin)
    if kind == "titles":
        row = await db.fetch_one("SELECT title_type FROM forest_titles WHERE id = $1", item_id)
        granted = title_rules.GRANTS[row["title_type"]]
        if approve and granted is None:
            raise HTTPException(status_code=409, detail=_FC_BY_CONVENTION)
        body = titles.TitleDecisionIn(
            decision=granted if approve else "rejete", motif=motif, **(act or {})
        )
        return await titles.decide_title(item_id, body, admin=admin)
    if kind == "followups":
        body = controls.FollowupStatus(
            status="annule" if approve else "notifie",
            motif=motif or "Contestation acceptée par le Ministère",
        )
        return await controls.set_followup_status(item_id, body, admin=admin)
    raise HTTPException(status_code=404, detail="Type de dossier inconnu")
