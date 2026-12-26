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
    custody,
    db,
    declarations_register,
    documents_register,
    links,
    ministry,
    proofs,
    studies,
)

#: Readable labels for compliance codes (Loi 016/01 · RDUE).
CODE_LABELS = {
    "below_dme": "Sous le DME (art. 124)",
    "reserved_species": "Essence mise en réserve",
    "duplicate_code": "Code arbre en doublon",
    "outside_aac": "Arbre hors de l'AAC",
    "no_measurement": "Diamètre non mesuré",
    "kept_tree": "Arbre à préserver (art. 122)",
    "cites_listed": "Espèce CITES",
    "cites_without_permit": "Espèce CITES sans permis d'exportation",
    "in_protected_area": "Dans une aire protégée",
    "outside_concession": "Hors concession forestière",
    "missing_position": "Pied sans position GPS (bloqué : arbre intraçable)",
    "aac_closed": "AAC fermée",
    "title_not_exploitable": "Titre sans droit d'exploiter",
    "logbook_not_kept": "Abattages sans référence SNTBG",
    "document": "Pièce non valide",
    "tax": "Taxe impayée (art. 283)",
    "title": "Titre non actif",
    "aac": "AAC non ouverte",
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


async def _declaration(item_id: int) -> tuple[list, list, list]:
    head = await db.fetch_one("SELECT * FROM felling_declarations WHERE id = $1", item_id)
    trees = await declarations_register.trees(item_id)
    permit = await declarations_register.permit(head.get("aac_id"))
    felled = sum(t["tree_status"] in custody.FELLED for t in trees)
    facts = _facts(
        ("Titre", declarations_register.title_name(head)),
        ("UFA", head.get("ufa_label")),
        ("AAC", head.get("aac_label")),
        ("Campagne", head.get("campaign_year")),
        (
            "Autorisation de l'AAC",
            permit
            and " · ".join(
                p
                for p in (
                    fr_format.authorization_label(permit.get("authorization_type")),
                    permit.get("reference"),
                )
                if p
            ),
        ),
        ("Fin de l'autorisation", permit and permit.get("valid_to")),
        ("Pieds déclarés", len(trees)),
        ("Pieds abattus", f"{felled} sur {len(trees)}" if felled else None),
    )
    checks = []
    if head["status"] == "soumise":
        checks = await _declaration_checks(item_id, head, trees)
    items = [
        {
            "label": t["tree_code"],
            "detail": " · ".join(
                p
                for p in (
                    t["species_scientific_name"],
                    f"{fr_format.fr_num(t['measured_dbh_cm'], 1)} cm"
                    if t["measured_dbh_cm"] is not None
                    else None,
                    f"DME {fr_format.fr_num(t['dme_cm'], 1)} cm"
                    if t["dme_cm"] is not None
                    else None,
                    custody.STATUS_LABELS[t["tree_status"]]
                    if t["tree_status"] in custody.FELLED
                    else None,
                )
                if p
            ),
            "flags": compliance.violations(t["violations"]),
        }
        for t in trees
    ]
    return facts, checks, items


async def _declaration_checks(item_id: int, head: dict, trees: list[dict]) -> list[dict]:
    assessment = await compliance.evaluate(item_id) or {"blockers": [], "warnings": []}
    gate = await compliance.authorization_gate(head.get("aac_id"), None)
    checks = [
        _check("ko", compliance.GATE_LABELS.get(gate, gate))
        if gate
        else _check("ok", "Autorisation d'exploiter de l'AAC en cours (art. 14 et 121)")
    ]
    checks += [
        _check(
            "ko",
            f"{_label(b['code'])} · {b['tree_code']}" if b.get("tree_code") else _label(b["code"]),
        )
        for b in assessment["blockers"]
    ]
    if not assessment["blockers"]:
        checks.append(_check("ok", "Diamètres, position et essences conformes (art. 124)"))
    felled = sum(t["tree_status"] in custody.FELLED for t in trees)
    if felled:
        checks.append(_check("warn", f"Pieds abattus avant la vérification : {felled}"))
    absent = sum(not t["inventoried"] for t in trees)
    checks.append(
        _check("warn", f"Pieds absents de l'inventaire d'exploitation : {absent} (art. 62)")
        if absent
        else _check("ok", "Pieds repris de l'inventaire d'exploitation (art. 62)")
    )
    provisional = sum((t["dme_source"] or "").startswith("provisional") for t in trees)
    if provisional:
        checks.append(_check("warn", f"Pieds contrôlés sur un DME provisoire : {provisional}"))
    docs = await _doc_labels()
    for w in assessment["warnings"]:
        label = _label(w.get("code") or w.get("kind"))
        detail = _warning_detail(w, docs)
        checks.append(_check("warn", f"{label} · {detail}" if detail else label))
    return checks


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
    )
    checks = [
        _check("ok", "Titre actif")
        if a["title_status"] == "actif"
        else _check("warn", f"Titre {a['title_status']}"),
        _check("ok", "Plan déposé")
        if a.get("plan_document_id")
        else _check("warn", "Plan non joint"),
    ]
    return facts, checks, []


async def _pao(item_id: int) -> tuple[list, list, list]:
    b = await db.fetch_one(
        "SELECT b.*, u.label AS ufa_label, t.status AS title_status, t.reference AS title_reference,"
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
        else _check("warn", "DME provisoires (UFA sans arrêté)"),
    ]
    return facts, checks, []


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


async def _eudr(item_id: int) -> tuple[list, list, list]:
    e = await db.fetch_one("SELECT * FROM eudr_diligence WHERE id = $1", item_id)
    felled = e.get("felled_stem_count") or 0
    located = e.get("geolocated_stem_count") or 0
    outside = e.get("outside_parcel_stem_count") or 0
    facts = _facts(
        ("Parcelle", e.get("parcel_label")),
        ("Grumes abattues", felled),
        ("Grumes géolocalisées", located),
        ("Hors parcelle", outside),
        ("Volume déclaré (m³)", e.get("declared_volume_m3")),
    )
    checks = [
        _check("ok", "Parcelle cartographiée")
        if e.get("parcel_geom") is not None
        else _check("warn", "Parcelle sans polygone"),
        _check("ok", "Toutes les grumes géolocalisées")
        if felled and located >= felled
        else _check("warn", f"{located}/{felled} grumes géolocalisées"),
        _check("ok", "Aucune grume hors parcelle")
        if outside == 0
        else _check("warn", f"{outside} grume(s) hors parcelle"),
    ]
    return facts, checks, []


async def _title(item_id: int) -> tuple[list, list, list]:
    t = await db.fetch_one("SELECT * FROM forest_titles WHERE id = $1", item_id)
    facts = _facts(
        ("Titre", t["title_type"]),
        ("Référence", t.get("reference")),
        ("Surface (ha)", t.get("surface_ha")),
        ("Domaine", t.get("zone")),
    )
    warnings = await compliance.assess_org_warnings(t.get("holder_org_id"))
    docs = await _doc_labels()
    checks = [
        _check("warn", f"{_label(w['kind'])} · {_warning_detail(w, docs)}".rstrip(" ·"))
        for w in warnings
    ]
    if not checks:
        checks.append(_check("ok", "Pièces et taxes de l'organisation à jour"))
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
    "declarations": _declaration,
    "documents": _document,
    "authorizations": _authorization,
    "pao": _pao,
    "studies": _study,
    "certifications": _certification,
    "eudr": _eudr,
    "titles": _title,
    "followups": _followup,
}

#: Text the Ministry verifies each queue against (documents carry their own).
LEGAL_BASIS = {
    "declarations": "Loi 016/01 art. 14, 62, 121 et 124 ; décret 689/2004 art. 58",
    "authorizations": "Loi 016/01 art. 14 et 121",
    "pao": "Loi 016/01 art. 45 et 121",
    "studies": "Loi 016/01 · Loi 007/2014",
    "eudr": "Règlement (UE) 2023/1115 (RDUE)",
    "titles": "Loi 016/01 art. 106 à 110",
    "followups": "Loi 016/01 art. 15",
}

#: Label of the favourable outcome: a verification, never a delivery.
APPROVE_LABEL = dict.fromkeys(_DETAIL, "Conforme") | {"followups": "Accepter la contestation"}


#: Queues whose files keep their page once verified, with the result they received.
_VERIFIED = {
    "declarations": declarations_register.verified,
    "documents": documents_register.verified,
    "certifications": certifications_register.verified,
}


async def _permit_record(declaration_id: int) -> tuple[str | None, int]:
    row = await db.fetch_one(
        "SELECT aac_id FROM felling_declarations WHERE id = $1", declaration_id
    )
    permit = await declarations_register.permit(row["aac_id"] if row else None)
    return ("authorization", permit["id"]) if permit else (None, declaration_id)


async def detail(kind: str, item_id: int) -> dict:
    if kind not in _DETAIL:
        raise HTTPException(status_code=404, detail="Type de dossier inconnu")
    base = await _VERIFIED[kind](item_id) if kind in _VERIFIED else None
    decided = base is not None
    if base is None:
        base = await _base(kind, item_id)
    facts, checks, items = await _DETAIL[kind](item_id)
    proof = None
    felling_log = None
    record_type, record_id = proofs.QUEUE_RECORD.get(kind), item_id
    if kind == "declarations":
        # The document proving the right to fell is the authorization of the AAC.
        record_type, record_id = await _permit_record(item_id)
        felling_log = await proofs.list_files("felling_log", item_id)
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
    if kind in LEGAL_BASIS:
        facts.append({"label": "Base légale", "value": LEGAL_BASIS[kind]})
    return {
        **base,
        "proof": proof,
        "felling_log": felling_log,
        "links": linked,
        "facts": facts,
        "checks": checks,
        "items": items,
        "approve_label": APPROVE_LABEL[kind],
        "can_complement": kind == "documents",
        "blocking": not decided and any(c["level"] == "ko" for c in checks),
    }


async def decide(
    kind: str, item_id: int, approve: bool, motif: str | None, admin: dict, complement: bool = False
) -> dict:
    """Apply the decision through the domain endpoint (its rules, its checks)."""
    from app.api import certifications, controls, documents, eudr, felling, titles

    motif = (motif or "").strip() or None
    if complement and kind != "documents":
        raise HTTPException(status_code=400, detail="Complément uniquement pour les pièces")
    if not approve and not motif:
        raise HTTPException(status_code=400, detail="Motif obligatoire pour rejeter")
    await _base(kind, item_id)
    if kind == "declarations":
        body = felling.DecisionIn(decision="autorisee" if approve else "rejetee", motif=motif)
        return await felling.decide(item_id, body, user=admin)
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
    if kind == "eudr":
        body = eudr.DiligenceDecisionIn(status="valide" if approve else "rejete", motif=motif)
        return await eudr.decide_diligence(item_id, body, admin=admin)
    if kind == "titles":
        body = titles.TitleDecisionIn(decision="exploration" if approve else "rejete", motif=motif)
        return await titles.decide_title(item_id, body, admin=admin)
    if kind == "followups":
        body = controls.FollowupStatus(
            status="annule" if approve else "notifie",
            motif=motif or "Contestation acceptée par le Ministère",
        )
        return await controls.set_followup_status(item_id, body, admin=admin)
    raise HTTPException(status_code=404, detail="Type de dossier inconnu")
