"""Certificate of a PPF / EIE study, recorded from the document the Ministry verified."""

from fastapi import HTTPException

from app.services import db

#: Document type -> study it certifies.
CERTIFICATE_OF = {
    "certificat_conformite_ppf": "ppf",
    "certificat_conformite_eie": "eie",
}


async def check(doc_id: int) -> dict | None:
    """The certificate about to be verified and its study; 409 when no study can receive it."""
    doc = await db.fetch_one(
        "SELECT id, scope_type, scope_id, doc_type, reference, issued_at"
        " FROM legal_documents WHERE id = $1",
        doc_id,
    )
    if doc is None or doc["scope_type"] != "title" or doc["doc_type"] not in CERTIFICATE_OF:
        return None
    kind = CERTIFICATE_OF[doc["doc_type"]]
    if not (doc["reference"] or "").strip():
        raise HTTPException(
            status_code=409,
            detail="Référence du certificat manquante : demandez un complément",
        )
    rows = await db.fetch_all(
        "SELECT id, certificate_ref, certificate_document_id FROM environmental_studies"
        " WHERE title_id = $1 AND study_type = $2 AND status = 'valide'"
        " ORDER BY created_at DESC, id DESC",
        doc["scope_id"],
        kind,
    )
    if not rows:
        raise HTTPException(
            status_code=409,
            detail=f"Le certificat exige une étude {kind.upper()} du titre vérifiée conforme",
        )
    study = next((r for r in rows if r["certificate_document_id"] == doc["id"]), None) or next(
        (r for r in rows if not r["certificate_ref"]), None
    )
    if study is None:
        raise HTTPException(
            status_code=409, detail=f"L'étude {kind.upper()} du titre a déjà son certificat"
        )
    return {"doc": dict(doc), "study_id": study["id"]}


async def apply(act: dict, admin_id: int) -> int:
    """Record the verified certificate on its study."""
    doc = act["doc"]
    await db.execute(
        "UPDATE environmental_studies SET certificate_ref = $1, certificate_issued_at = $2,"
        " certificate_issued_by = $3, certificate_document_id = $4 WHERE id = $5",
        doc["reference"],
        doc["issued_at"],
        admin_id,
        doc["id"],
        act["study_id"],
    )
    return act["study_id"]


async def withdraw(doc_id: int) -> None:
    """A certificate no longer verified as compliant leaves its study."""
    await db.execute(
        "UPDATE environmental_studies SET certificate_ref = NULL, certificate_issued_at = NULL,"
        " certificate_issued_by = NULL, certificate_document_id = NULL"
        " WHERE certificate_document_id = $1",
        doc_id,
    )
