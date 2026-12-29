"""Conventions recorded from the document the Ministry verified.

The administration delivers the convention and the attestation outside the
application; the company uploads them and the Ministry verifies them. That
verification records the act on the title and moves the title's status.
"""

from fastapi import HTTPException

from app.services import db, title_rules

#: Document type -> convention it proves (CFAD: art. 108-110; FC: arrêté 0004/2020).
CONVENTION_OF = {
    "cpaet": "provisoire",
    "convention_provisoire": "provisoire",
    "convention_provisoire_gestion_fc": "provisoire",
    "convention_definitive": "definitive",
    "convention_gestion_fc": "definitive",
}
ATTESTATION = "attestation_conformite"

#: Titles whose status follows a verified convention.
TITLES_WITH_CONVENTION = ("CFAD", "FC")

_TARGET = {"provisoire": "provisoire", "definitive": "actif"}
_RANK = {"demande": 0, "exploration": 1, "provisoire": 2, "actif": 3, "expire": 3}


async def _document(doc_id: int) -> dict | None:
    row = await db.fetch_one(
        "SELECT id, scope_type, scope_id, doc_type, reference, issued_at, expires_at"
        " FROM legal_documents WHERE id = $1",
        doc_id,
    )
    if row is None or row["scope_type"] != "title":
        return None
    return dict(row) if row["doc_type"] in (*CONVENTION_OF, ATTESTATION) else None


async def _in_force(title_id: int) -> list[dict]:
    rows = await db.fetch_all(
        "SELECT id, convention_type, document_id FROM title_conventions"
        " WHERE title_id = $1 AND status = 'active'"
        " ORDER BY convention_type = 'definitive' DESC, id DESC",
        title_id,
    )
    return [dict(r) for r in rows]


async def check(doc_id: int) -> dict | None:
    """The act behind a document about to be verified; 409 when the order of the acts forbids it."""
    doc = await _document(doc_id)
    if doc is None:
        return None
    title = await db.fetch_one(
        "SELECT id, status, title_type, holder_org_id FROM forest_titles WHERE id = $1",
        doc["scope_id"],
    )
    if title is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    if title["status"] in ("rejete", "retire"):
        raise HTTPException(status_code=409, detail="Le titre est rejeté ou retiré")
    active = await _in_force(title["id"])
    if doc["doc_type"] == ATTESTATION:
        if not active:
            raise HTTPException(
                status_code=409, detail="L'attestation exige une convention en vigueur"
            )
        return {"doc": doc, "title": dict(title), "convention": active[0]}
    if not (doc["reference"] or "").strip():
        raise HTTPException(
            status_code=409,
            detail="Référence de la convention manquante : demandez un complément",
        )
    if CONVENTION_OF[doc["doc_type"]] == "definitive":
        if not any(c["convention_type"] == "provisoire" for c in active):
            raise HTTPException(
                status_code=409,
                detail="La convention définitive exige une convention provisoire en vigueur",
            )
        if any(
            c["convention_type"] == "definitive" and c["document_id"] != doc["id"] for c in active
        ):
            raise HTTPException(
                status_code=409, detail="Une convention définitive est déjà en vigueur"
            )
    await title_rules.check_holder(title["holder_org_id"], title["title_type"])
    twin = await db.fetch_one(
        "SELECT id FROM title_conventions WHERE title_id = $1 AND reference = $2"
        " AND document_id IS DISTINCT FROM $3",
        title["id"],
        doc["reference"],
        doc["id"],
    )
    if twin is not None:
        raise HTTPException(
            status_code=409, detail="Cette référence est déjà celle d'une autre convention du titre"
        )
    return {"doc": doc, "title": dict(title), "convention": None}


async def apply(act: dict, admin_id: int) -> str:
    """Record the verified act and return the status of the title."""
    doc, title = act["doc"], act["title"]
    if doc["doc_type"] == ATTESTATION:
        await db.execute(
            "UPDATE title_conventions SET attestation_ref = COALESCE($1, 'Sans référence'),"
            " attestation_issued_at = $2, attestation_issued_by = $3, attestation_document_id = $4"
            " WHERE id = $5",
            doc["reference"],
            doc["issued_at"],
            admin_id,
            doc["id"],
            act["convention"]["id"],
        )
        return title["status"]
    kind = CONVENTION_OF[doc["doc_type"]]
    await db.execute(
        "INSERT INTO title_conventions"
        " (title_id, convention_type, reference, signed_at, start_date, end_date, status,"
        "  decided_by, decided_at, created_by, document_id)"
        " VALUES ($1, $2, $3, $4, $4, $5, 'active', $6, now(), $6, $7)"
        " ON CONFLICT (document_id) DO UPDATE SET reference = EXCLUDED.reference,"
        "  signed_at = EXCLUDED.signed_at, start_date = EXCLUDED.start_date,"
        "  end_date = EXCLUDED.end_date, status = 'active', decision_motif = NULL,"
        "  decided_by = EXCLUDED.decided_by, decided_at = now()",
        title["id"],
        kind,
        doc["reference"],
        doc["issued_at"],
        doc["expires_at"],
        admin_id,
        doc["id"],
    )
    target = _TARGET[kind]
    if _RANK.get(title["status"], 9) >= _RANK[target]:
        return title["status"]
    await db.execute(
        "UPDATE forest_titles SET status = $1, decided_by = $2, decided_at = now(),"
        " decision_motif = NULL WHERE id = $3",
        target,
        admin_id,
        title["id"],
    )
    return target
