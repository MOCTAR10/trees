"""Document vault: company submission, checklist, Ministry verification."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.api.organizations import require_org
from app.core.deps import require_roles
from app.services import compass, conventions, db, links, proofs, studies
from app.services.compliance import DOC_STATUS_SQL, PROOF_STATE_SQL

router = APIRouter()

ScopeType = Literal["company", "title", "ufa", "aac", "product", "social"]


class DocumentIn(BaseModel):
    scope_type: ScopeType
    scope_id: int
    doc_type: str
    reference: str | None = None
    authority: str | None = None
    issued_at: date | None = None
    expires_at: date | None = None
    file_url: str | None = None


class VerificationIn(BaseModel):
    status: Literal["valide", "rejete", "complement"]
    notes: str | None = None


async def _owns_scope(user: dict, scope_type: str, scope_id: int) -> None:
    org_id = require_org(user)
    if scope_type in ("company", "product", "social"):
        if scope_id != org_id:
            raise HTTPException(status_code=403, detail="Document d'une autre organisation")
        return
    if scope_type in ("title",):
        owner = await db.fetch_one(
            "SELECT holder_org_id FROM forest_titles WHERE id = $1", scope_id
        )
        if owner is None:
            raise HTTPException(status_code=404, detail="Titre introuvable")
        if owner["holder_org_id"] != org_id:
            raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
        return
    if scope_type in ("ufa", "aac"):
        sql = (
            "SELECT t.holder_org_id FROM management_units u"
            " JOIN forest_titles t ON t.id = u.title_id"
            " WHERE u.id = $1"
            if scope_type == "ufa"
            else "SELECT t.holder_org_id FROM annual_cut_blocks a"
            " JOIN management_units u ON u.id = a.ufa_id"
            " JOIN forest_titles t ON t.id = u.title_id"
            " WHERE a.id = $1"
        )
        owner = await db.fetch_one(sql, scope_id)
        if owner is None:
            raise HTTPException(status_code=404, detail="Unité/AAC introuvable")
        if owner["holder_org_id"] != org_id:
            raise HTTPException(status_code=403, detail="Unité/AAC d'une autre organisation")
        return


@router.post("/upload")
async def upload(body: DocumentIn, user: dict = Depends(require_roles("company"))):
    doc_type = await db.fetch_one("SELECT code FROM document_types WHERE code = $1", body.doc_type)
    if doc_type is None:
        raise HTTPException(status_code=400, detail=f"Type de document inconnu: {body.doc_type}")
    await _owns_scope(user, body.scope_type, body.scope_id)
    if body.issued_at and body.expires_at and body.expires_at < body.issued_at:
        raise HTTPException(
            status_code=400,
            detail="Dates incohérentes : l'expiration précède la délivrance",
        )

    existing = await db.fetch_one(
        "SELECT id FROM legal_documents WHERE scope_type = $1 AND scope_id = $2 AND doc_type = $3",
        body.scope_type,
        body.scope_id,
        body.doc_type,
    )
    if existing is None:
        row = await db.fetch_one(
            """
            INSERT INTO legal_documents
                (scope_type, scope_id, doc_type, reference, authority,
                 issued_at, expires_at, file_url, status, submitted_by)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'soumis', $9)
            RETURNING id, scope_type, scope_id, doc_type, status
            """,
            body.scope_type,
            body.scope_id,
            body.doc_type,
            body.reference,
            body.authority,
            body.issued_at,
            body.expires_at,
            body.file_url,
            user["id"],
        )
    else:
        row = await db.fetch_one(
            """
            UPDATE legal_documents
            SET reference = $1, authority = $2, issued_at = $3, expires_at = $4,
                file_url = $5, status = 'soumis', submitted_by = $6, notes = NULL,
                verified_by = NULL, verified_at = NULL, created_at = now()
            WHERE id = $7
            RETURNING id, scope_type, scope_id, doc_type, status
            """,
            body.reference,
            body.authority,
            body.issued_at,
            body.expires_at,
            body.file_url,
            user["id"],
            existing["id"],
        )
        await proofs.supersede("document", existing["id"])
    return dict(row)


@router.get("/checklist")
async def company_checklist(
    scope_type: ScopeType = "company",
    scope_id: int | None = Query(None),
    user: dict = Depends(require_roles("company")),
):
    org_id = require_org(user)
    if scope_type in ("company", "product", "social"):
        rows = await db.fetch_all(
            "SELECT id, scope_type, scope_id, doc_type, authority, reference,"
            f" issued_at, expires_at, {DOC_STATUS_SQL} AS status, {PROOF_STATE_SQL} AS proof_state, created_at"
            " FROM legal_documents WHERE scope_type = $1 AND scope_id = $2"
            " ORDER BY created_at DESC",
            scope_type,
            org_id,
        )
        return [dict(r) for r in rows]
    if scope_id is None:
        raise HTTPException(status_code=400, detail="scope_id requis pour ce portée")
    await _owns_scope(user, scope_type, scope_id)
    rows = await db.fetch_all(
        "SELECT id, scope_type, scope_id, doc_type, authority, reference,"
        f" issued_at, expires_at, {DOC_STATUS_SQL} AS status, {PROOF_STATE_SQL} AS proof_state, created_at"
        " FROM legal_documents WHERE scope_type = $1 AND scope_id = $2"
        " ORDER BY created_at DESC",
        scope_type,
        scope_id,
    )
    return [dict(r) for r in rows]


@router.get("/mine")
async def my_documents(user: dict = Depends(require_roles("company"))):
    """Every document of the organisation, whatever it proves, and where one can be filed."""
    org_id = require_org(user)
    targets = await db.fetch_all(
        """
        SELECT 'title' AS scope_type, t.id, t.title_type || ' ' || COALESCE(t.reference, '') AS label
        FROM forest_titles t WHERE t.holder_org_id = $1
        UNION ALL
        SELECT 'ufa', u.id, u.label FROM management_units u
        JOIN forest_titles t ON t.id = u.title_id WHERE t.holder_org_id = $1
        UNION ALL
        SELECT 'aac', b.id, b.label FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id WHERE t.holder_org_id = $1
        ORDER BY 1, 3
        """,
        org_id,
    )
    rows = await db.fetch_all(
        "SELECT d.id, d.scope_type, d.scope_id, d.doc_type, d.reference, d.issued_at, d.expires_at,"
        " d.status, d.proof_state, d.notes, d.created_at, dt.label, dt.authority, dt.legal_ref,"
        " d.finished, d.expires_at < CURRENT_DATE AS expired"
        f" FROM (SELECT ld.*, {PROOF_STATE_SQL} AS proof_state,"
        f" coalesce({links.FINISHED_STEP_SQL}, FALSE) AS finished FROM legal_documents ld) d"
        " LEFT JOIN document_types dt ON dt.code = d.doc_type"
        " JOIN v_document_owner x ON x.document_id = d.id"
        " WHERE d.status <> 'manquant' AND x.org_id = $1"
        " ORDER BY d.created_at DESC LIMIT 500",
        org_id,
    )
    linked = await links.for_documents(org_id)
    return {
        "documents": [dict(r) | {"links": linked.get(r["id"])} for r in rows],
        "targets": [dict(t) for t in targets],
    }


@router.get("/compass")
async def document_compass(
    user: dict = Depends(require_roles("admin", "company")),
):
    """Document compass: circuit of each stakeholder, issuer, article and linked documents."""
    return await compass.load(user.get("organization_id"))


@router.get("/types")
async def list_document_types(_user: dict = Depends(require_roles("company", "admin"))):
    rows = await db.fetch_all(
        "SELECT code, label, scope_type, authority, validity_months, default_blocking, legal_ref"
        " FROM document_types ORDER BY scope_type, label",
    )
    requires: dict[str, list[str]] = {}
    for link in await links.catalogue():
        if not link["optional"]:
            requires.setdefault(link["doc_type"], []).append(link["requires_label"])
    return [dict(r) | {"requires": requires.get(r["code"], [])} for r in rows]


@router.get("")
async def list_documents(
    scope_type: str | None = Query(None),
    status: str | None = Query(None),
    org_id: int | None = Query(None),
    _admin: dict = Depends(require_roles("admin")),
):
    conditions: list[str] = []
    values: list = []
    if scope_type is not None:
        conditions.append(f"scope_type = ${len(values) + 1}")
        values.append(scope_type)
    if status is not None:
        conditions.append(f"({DOC_STATUS_SQL}) = ${len(values) + 1}")
        values.append(status)
    if org_id is not None:
        conditions.append(f"scope_id = ${len(values) + 1}")
        values.append(org_id)
    where = f" WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = await db.fetch_all(
        "SELECT id, scope_type, scope_id, doc_type, authority, reference,"
        f" issued_at, expires_at, {DOC_STATUS_SQL} AS status, {PROOF_STATE_SQL} AS proof_state,"
        " submitted_by, verified_by,"
        " verified_at, notes, created_at"
        f" FROM legal_documents{where} ORDER BY created_at DESC LIMIT 500",
        *values,
    )
    return [dict(r) for r in rows]


@router.patch("/{doc_id}")
async def verify(
    doc_id: int,
    body: VerificationIn,
    admin: dict = Depends(require_roles("admin")),
):
    if body.status in ("rejete", "complement") and not (body.notes or "").strip():
        raise HTTPException(
            status_code=400,
            detail="Motif obligatoire pour rejeter une pièce ou demander un complément",
        )
    act = certificate = None
    if body.status == "valide":
        await proofs.require_file("document", doc_id)
        act = await conventions.check(doc_id)
        certificate = await studies.check(doc_id)
    row = await db.fetch_one(
        "UPDATE legal_documents SET status = $1, notes = $2, verified_by = $3, verified_at = now()"
        " WHERE id = $4 RETURNING id, scope_type, scope_id, doc_type, status, verified_by",
        body.status,
        body.notes,
        admin["id"],
        doc_id,
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Document introuvable")
    result = dict(row)
    if act is not None:
        result["title_status"] = await conventions.apply(act, admin["id"])
    if certificate is not None:
        result["study_id"] = await studies.apply(certificate, admin["id"])
    elif body.status != "valide" and row["doc_type"] in studies.CERTIFICATE_OF:
        await studies.withdraw(doc_id)
    return result
