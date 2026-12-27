"""Follow-up of the forest taxes: the receipts of the companies, verified by the Ministry.

The application computes and issues no tax. The company records the receipt it was given and
attaches it; a tax is paid once the Ministry has verified that receipt.
"""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.api.organizations import require_org
from app.core.deps import require_roles
from app.services import db, proofs

router = APIRouter()

TaxType = Literal[
    "superficie",
    "abattage",
    "surveillance",
    "transformation",
    "renouvellement",
    "transfert",
    "fermage",
]


class TaxIn(BaseModel):
    tax_type: TaxType
    period_year: int = Field(..., ge=2000, le=2100)
    amount_fcfa: float = Field(..., gt=0)
    paid_at: date
    receipt_ref: str = Field(..., min_length=1)
    title_id: int | None = None
    document_id: int | None = None


class TaxStatusIn(BaseModel):
    status: Literal["paye", "non_conforme"]
    motif: str | None = None


async def _submit(
    org_id: int,
    title_id: int | None,
    tax_type: str,
    period_year: int,
    amount_fcfa: float,
    receipt_ref: str,
    paid_at: date,
    due_id: int | None,
    document_id: int | None = None,
) -> dict:
    """A receipt waits for the Ministry; the due it answers is linked to it."""
    receipt = await db.fetch_one(
        """
        INSERT INTO tax_receipts
            (org_id, title_id, tax_type, period_year, amount_fcfa, receipt_ref, paid_at,
             status, document_id, due_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, 'a_verifier', $8, $9)
        RETURNING id, org_id, tax_type, period_year, amount_fcfa, status
        """,
        org_id,
        title_id,
        tax_type,
        period_year,
        amount_fcfa,
        receipt_ref.strip(),
        paid_at,
        document_id,
        due_id,
    )
    if due_id is not None:
        await db.execute("UPDATE tax_dues SET receipt_id = $1 WHERE id = $2", receipt["id"], due_id)
    return dict(receipt)


@router.post("", status_code=201)
async def record_tax(body: TaxIn, user: dict = Depends(require_roles("company"))):
    """Record a receipt to verify; it answers the matching open due (same title, tax, year)."""
    org_id = require_org(user)
    if body.title_id is not None:
        title = await db.fetch_one(
            "SELECT holder_org_id FROM forest_titles WHERE id = $1", body.title_id
        )
        if title is None:
            raise HTTPException(status_code=404, detail="Titre introuvable")
        if title["holder_org_id"] != org_id:
            raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
    due = await db.fetch_one(
        "SELECT id FROM tax_dues WHERE org_id = $1 AND tax_type = $2 AND period_year = $3"
        " AND receipt_id IS NULL AND ($4::int IS NULL OR title_id = $4)"
        " ORDER BY due_at NULLS LAST, id LIMIT 1",
        org_id,
        body.tax_type,
        body.period_year,
        body.title_id,
    )
    due_id = due["id"] if due else None
    receipt = await _submit(
        org_id,
        body.title_id,
        body.tax_type,
        body.period_year,
        body.amount_fcfa,
        body.receipt_ref,
        body.paid_at,
        due_id,
        body.document_id,
    )
    return {**receipt, "due_id": due_id}


@router.get("")
async def list_taxes(user: dict = Depends(require_roles("company", "admin"))):
    org_id = None if user["role"] == "admin" else require_org(user)
    rows = await db.fetch_all(
        """
        SELECT r.id, r.org_id, o.name AS org_name, r.title_id, t.reference AS title_ref,
               r.tax_type, r.period_year, r.amount_fcfa, r.receipt_ref, r.paid_at, r.due_at,
               r.due_id, r.status, r.decision_motif, r.verified_at, r.created_at
        FROM tax_receipts r
        LEFT JOIN organizations o ON o.id = r.org_id
        LEFT JOIN forest_titles t ON t.id = r.title_id
        WHERE $1::int IS NULL OR r.org_id = $1
        ORDER BY r.created_at DESC LIMIT 500
        """,
        org_id,
    )
    return [dict(r) for r in rows]


@router.patch("/{tax_id}")
async def verify_receipt(
    tax_id: int,
    body: TaxStatusIn,
    admin: dict = Depends(require_roles("admin")),
):
    """The Ministry opens the receipt and concludes; a refused one leaves the due open."""
    motif = (body.motif or "").strip() or None
    if body.status == "non_conforme" and not motif:
        raise HTTPException(status_code=400, detail="Motif obligatoire : quittance non conforme")
    current = await db.fetch_one("SELECT status FROM tax_receipts WHERE id = $1", tax_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Quittance introuvable")
    if current["status"] in ("paye", "non_conforme"):
        raise HTTPException(status_code=409, detail="Quittance déjà vérifiée")
    if body.status == "paye":
        await proofs.require_file("tax_receipt", tax_id)
    row = await db.fetch_one(
        "UPDATE tax_receipts SET status = $1, decision_motif = $2, verified_by = $3,"
        " verified_at = now() WHERE id = $4"
        " RETURNING id, org_id, tax_type, period_year, status, decision_motif",
        body.status,
        motif,
        admin["id"],
        tax_id,
    )
    if body.status == "non_conforme":
        await db.execute("UPDATE tax_dues SET receipt_id = NULL WHERE receipt_id = $1", tax_id)
    return dict(row)


# ---------------------------------------------------------------------------
# Échéances (tax dues): amounts claimed outside the application, noted by the
# Ministry to follow them. Status is derived — paye (receipt verified) /
# a_verifier (receipt waiting) / en_retard (due_at passed, art. 283) / du.
# ---------------------------------------------------------------------------

_DUE_SELECT = (
    "SELECT d.id, d.org_id, d.title_id, d.tax_type, d.period_year,"
    " d.amount_fcfa, d.due_at, d.notes, d.receipt_id, d.created_at,"
    " r.paid_at, r.receipt_ref, r.amount_fcfa AS receipt_amount_fcfa, r.status AS receipt_status,"
    " (SELECT x.decision_motif FROM tax_receipts x WHERE d.receipt_id IS NULL AND x.due_id = d.id"
    "   AND x.status = 'non_conforme' ORDER BY x.id DESC LIMIT 1) AS refusal_motif,"
    " t.reference AS title_ref, o.name AS org_name"
    " FROM tax_dues d"
    " LEFT JOIN tax_receipts r ON r.id = d.receipt_id"
    " LEFT JOIN forest_titles t ON t.id = d.title_id"
    " LEFT JOIN organizations o ON o.id = d.org_id"
)


class TaxDueIn(BaseModel):
    title_id: int
    tax_type: TaxType
    period_year: int = Field(..., ge=2000, le=2100)
    amount_fcfa: float = Field(..., gt=0)
    due_at: date | None = None
    notes: str | None = None


class SettlementIn(BaseModel):
    amount_fcfa: float = Field(..., gt=0)
    receipt_ref: str = Field(..., min_length=1)
    paid_at: date


def _as_date(value):
    if value is None or isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _due_payload(row) -> dict:
    payload = dict(row)
    due = _as_date(payload.get("due_at"))
    if payload.get("receipt_id") is not None:
        status = "paye" if payload.get("receipt_status") == "paye" else "a_verifier"
    elif due is not None and due < date.today():
        status = "en_retard"
    else:
        status = "du"
    payload["status"] = status
    return payload


@router.post("/dues", status_code=201)
async def create_due(body: TaxDueIn, admin: dict = Depends(require_roles("admin"))):
    title = await db.fetch_one(
        "SELECT holder_org_id FROM forest_titles WHERE id = $1", body.title_id
    )
    if title is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    row = await db.fetch_one(
        """
        INSERT INTO tax_dues
            (org_id, title_id, tax_type, period_year, amount_fcfa, due_at, notes, created_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, org_id, title_id, tax_type, period_year, amount_fcfa, due_at,
                  notes, receipt_id, created_at
        """,
        title["holder_org_id"],
        body.title_id,
        body.tax_type,
        body.period_year,
        body.amount_fcfa,
        body.due_at,
        body.notes,
        admin["id"],
    )
    return _due_payload(row)


@router.get("/dues")
async def list_dues(
    period_year: int | None = Query(None, ge=2000, le=2100),
    status: Literal["du", "en_retard", "a_verifier", "paye"] | None = None,
    title_id: int | None = None,
    user: dict = Depends(require_roles("company", "admin")),
):
    where: list[str] = []
    args: list = []
    if user["role"] != "admin":
        args.append(require_org(user))
        where.append(f"d.org_id = ${len(args)}")
    if period_year is not None:
        args.append(period_year)
        where.append(f"d.period_year = ${len(args)}")
    if title_id is not None:
        args.append(title_id)
        where.append(f"d.title_id = ${len(args)}")
    clause = (" WHERE " + " AND ".join(where)) if where else ""
    rows = await db.fetch_all(
        f"{_DUE_SELECT}{clause} ORDER BY d.period_year DESC, d.created_at DESC LIMIT 500", *args
    )
    payloads = [_due_payload(r) for r in rows]
    if status is not None:
        payloads = [p for p in payloads if p["status"] == status]
    return payloads


@router.post("/dues/{due_id}/settle")
async def settle_due(
    due_id: int,
    body: SettlementIn,
    user: dict = Depends(require_roles("company")),
):
    org_id = require_org(user)
    due = await db.fetch_one("SELECT * FROM tax_dues WHERE id = $1", due_id)
    if due is None:
        raise HTTPException(status_code=404, detail="Échéance introuvable")
    if due["org_id"] != org_id:
        raise HTTPException(status_code=403, detail="Échéance d'une autre organisation")
    if due["receipt_id"] is not None:
        raise HTTPException(
            status_code=409, detail="Une quittance est déjà déposée pour cette échéance"
        )
    await _submit(
        org_id,
        due["title_id"],
        due["tax_type"],
        due["period_year"],
        body.amount_fcfa,
        body.receipt_ref,
        body.paid_at,
        due_id,
    )
    updated = await db.fetch_one(f"{_DUE_SELECT} WHERE d.id = $1", due_id)
    return _due_payload(updated)
