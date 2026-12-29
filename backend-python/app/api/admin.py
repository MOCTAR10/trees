"""Admin interface: user management + platform stats."""

from datetime import UTC, date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from app.core import security
from app.core.deps import require_roles
from app.services import (
    accounts,
    authorities,
    db,
    decisions,
    documents_register,
    ministry,
    timber_register,
    titles_register,
)

router = APIRouter()

VALID_ROLES = {"operator", "company", "admin"}
_USER_COLUMNS = (
    "id, email, display_name, role, is_active, company_id, organization_id, "
    "first_name, last_name, matricule, created_at, last_login_at"
)


class CreateUserRequest(BaseModel):
    email: str
    display_name: str | None = None
    password: str
    first_name: str | None = None
    last_name: str | None = None
    matricule: str | None = None
    role: str


class UpdateUserRequest(BaseModel):
    email: str | None = None
    is_active: bool | None = None
    display_name: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    matricule: str | None = None
    role: str | None = None
    password: str | None = None
    organization_id: int | None = None


@router.post("/users", status_code=201)
async def create_user(body: CreateUserRequest, _admin: dict = Depends(require_roles("admin"))):
    if body.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Rôle invalide: {body.role}")
    if body.role != "admin":
        raise HTTPException(
            status_code=422,
            detail="Un agent ou un gestionnaire se crée dans son organisation",
        )

    first = (body.first_name or "").strip() or None
    last = (body.last_name or "").strip() or None
    display = (body.display_name or "").strip() or " ".join(p for p in (first, last) if p)
    if not display:
        raise HTTPException(status_code=422, detail="Prénom et nom requis")
    email = await accounts.free_email(body.email)
    accounts.check_password(body.password)

    row = await db.fetch_one(
        """
        INSERT INTO users
            (email, display_name, role, password_hash, first_name, last_name, matricule)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, email, display_name, role, company_id, organization_id,
                  first_name, last_name, matricule, created_at
        """,
        email,
        display,
        body.role,
        security.hash_password(body.password),
        first,
        last,
        (body.matricule or "").strip() or None,
    )
    return dict(row)


@router.get("/users")
async def list_users(admin: dict = Depends(require_roles("admin"))):
    rows = await db.fetch_all(
        f"SELECT {_USER_COLUMNS}, (SELECT o.name FROM organizations o"
        " WHERE o.id = users.organization_id) AS organization_name FROM users ORDER BY id"
    )
    return [dict(r) for r in rows]


@router.patch("/users/{user_id}")
async def update_user(
    user_id: int,
    body: UpdateUserRequest,
    admin: dict = Depends(require_roles("admin")),
):
    if body.role is not None and body.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Rôle invalide: {body.role}")
    if user_id == admin["id"] and body.is_active is False:
        raise HTTPException(status_code=400, detail="Impossible de désactiver votre propre compte")

    current = await db.fetch_one(f"SELECT {_USER_COLUMNS} FROM users WHERE id=$1", user_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    if body.role is not None and (body.role == "admin") != (current["role"] == "admin"):
        raise HTTPException(
            status_code=422, detail="Un compte Ministère ne change pas de rôle : créez un compte"
        )
    if current["role"] == "admin" and body.organization_id is not None:
        raise HTTPException(
            status_code=422, detail="Un compte Ministère n'appartient à aucune organisation"
        )

    sets: list[str] = []
    values: list = []
    if body.is_active is not None:
        sets.append(f"is_active=${len(values) + 1}")
        values.append(body.is_active)
    if body.display_name is not None:
        if not body.display_name.strip():
            raise HTTPException(status_code=422, detail="Prénom et nom requis")
        sets.append(f"display_name=${len(values) + 1}")
        values.append(body.display_name.strip())
    if body.email is not None:
        sets.append(f"email=${len(values) + 1}")
        values.append(await accounts.free_email(body.email, user_id))
    for column in ("first_name", "last_name", "matricule"):
        value = getattr(body, column)
        if value is not None:
            sets.append(f"{column}=${len(values) + 1}")
            values.append(value.strip() or None)
    if body.role is not None:
        sets.append(f"role=${len(values) + 1}")
        values.append(body.role)
    if body.password is not None:
        sets.append(f"password_hash=${len(values) + 1}")
        values.append(security.hash_password(accounts.check_password(body.password)))
        sets.append(f"password_changed_at=${len(values) + 1}")
        values.append(datetime.now(UTC))
    if body.organization_id is not None:
        org = await db.fetch_one("SELECT id FROM organizations WHERE id=$1", body.organization_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation introuvable")
        sets.append(f"organization_id=${len(values) + 1}")
        values.append(body.organization_id)

    role = body.role or current["role"]
    org_id = body.organization_id or current.get("organization_id")
    if role != "admin" and (body.role is not None or body.organization_id is not None):
        sets.append(f"company_id=${len(values) + 1}")
        values.append(await accounts.employer_of(org_id) if role == "operator" and org_id else None)

    if not sets:
        raise HTTPException(status_code=400, detail="Aucune modification fournie")

    values.append(user_id)
    row = await db.fetch_one(
        f"UPDATE users SET {', '.join(sets)} WHERE id=${len(values)} RETURNING {_USER_COLUMNS}",
        *values,
    )
    if row["role"] == "company" and org_id and (body.role or body.organization_id):
        await accounts.adopt_agents(org_id, row["id"])
    return dict(row)


@router.get("/stats")
async def stats(admin: dict = Depends(require_roles("admin"))):
    row = await db.fetch_one(
        """
        SELECT
            (SELECT count(*) FROM users) AS users,
            (SELECT count(*) FROM tree_scans) AS scans,
            (SELECT count(*) FROM tree_scans_and_residues) AS residues,
            (SELECT count(*) FROM tree_scans_and_residues
                WHERE status='available') AS residues_available,
            (SELECT count(*) FROM tree_scans_and_residues
                WHERE status='allocated') AS residues_allocated,
            (SELECT count(*) FROM tree_scans_and_residues
                WHERE status='collected') AS residues_collected,
        (SELECT coalesce(sum(
            coalesce(weight_branches_fine_kg, 0) + coalesce(weight_branches_thick_kg, 0)
            + coalesce(weight_bark_kg, 0) + coalesce(weight_foliar_kg, 0)
            + coalesce(weight_roots_kg, 0)), 0)
            FROM tree_scans_and_residues) AS waste_kg
        """
    )
    return dict(row)


@router.get("/inbox")
async def inbox(_admin: dict = Depends(require_roles("admin"))):
    """What waits for a Ministry decision: counters per queue, oldest first, alerts."""
    return await ministry.inbox()


@router.get("/authorities")
async def authority_compass(_admin: dict = Depends(require_roles("admin"))):
    """Legal compass: documents each administration delivers and files to verify."""
    data = await ministry.inbox()
    pending = {q["key"]: q["count"] for q in data["queues"]}
    types = await db.fetch_all(
        "SELECT code, label, authority, legal_ref, validity_months FROM document_types ORDER BY label"
    )
    return {
        "acting_authority": authorities.ACTING,
        "authorities": authorities.compass(pending, types),
    }


@router.get("/inbox/items")
async def inbox_items(
    kind: str | None = Query(None, alias="type"),
    province: str | None = Query(None),
    points: bool = Query(False),
    _admin: dict = Depends(require_roles("admin")),
):
    """Every pending file with its competent authority and province.

    ``points=true`` adds what the automatic checks found on each file.
    """
    items = await ministry.inbox_items(kind, province)
    return await decisions.with_points(items) if points else items


@router.get("/provinces")
async def provinces(_admin: dict = Depends(require_roles("admin"))):
    """The 9 provinces with the organisations holding titles there."""
    return await ministry.provinces_summary()


@router.get("/documents")
async def documents(_admin: dict = Depends(require_roles("admin"))):
    """National register of the legal documents filed by the companies."""
    return await documents_register.register()


@router.get("/titles")
async def titles(_admin: dict = Depends(require_roles("admin"))):
    """National register of forest titles."""
    return await titles_register.register()


@router.get("/titles/{title_id}")
async def title_sheet(title_id: int, _admin: dict = Depends(require_roles("admin"))):
    """One title: its right, UFA and AAC, pieces, and the files waiting for a decision."""
    sheet = await titles_register.sheet(title_id)
    if sheet is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    return sheet


class TimberFilters(BaseModel):
    q: str | None = Field(None, max_length=80)
    stage: str | None = None
    provinces: str | None = Field(
        None, max_length=120, description="Codes, séparés par des virgules"
    )
    org_id: int | None = None
    aac_id: int | None = None
    flag: Literal["sans_scan", "sans_reference", "a_preserver"] | None = None
    #: Trees whose last movement is of today, in Libreville.
    today: bool = False

    @property
    def province_codes(self) -> list[str]:
        return [code for code in (self.provinces or "").split(",") if code]


@router.get("/timber")
async def timber(
    f: TimberFilters = Depends(),
    limit: int = Query(200, ge=1, le=500),
    _admin: dict = Depends(require_roles("admin")),
):
    """National register of the trees followed, from the inventory to the mill."""
    return await timber_register.register(
        f.q, f.stage, f.province_codes, f.org_id, f.aac_id, f.flag, f.today, limit
    )


@router.get("/timber/pdf")
async def timber_pdf(f: TimberFilters = Depends(), _admin: dict = Depends(require_roles("admin"))):
    """The trees selected in the register, as a PDF."""
    content = await timber_register.pdf(
        f.q, f.stage, f.province_codes, f.org_id, f.aac_id, f.flag, f.today
    )
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="suivi_des_arbres.pdf"'},
    )


@router.get("/timber/positions")
async def timber_positions(
    limit: int = Query(3000, ge=1, le=5000),
    _admin: dict = Depends(require_roles("admin")),
):
    """Where the trees followed stand, for the national map."""
    return await timber_register.positions(limit)


@router.get("/timber/{code}")
async def timber_sheet(code: str, admin: dict = Depends(require_roles("admin"))):
    """One tree: its path, scans, transport documents and anomalies."""
    sheet = await timber_register.sheet(code, admin)
    if sheet is None:
        raise HTTPException(status_code=404, detail="Arbre inconnu au registre")
    return sheet


class DecisionRequest(BaseModel):
    approve: bool
    motif: str | None = None
    complement: bool = False
    #: Read on the act attached to the file (``fields`` of the detail page).
    reference: str | None = None
    issued_at: date | None = None
    valid_from: date | None = None
    valid_to: date | None = None


@router.get("/inbox/{kind}/{item_id}")
async def inbox_detail(kind: str, item_id: int, _admin: dict = Depends(require_roles("admin"))):
    """One pending file: facts, automatic checks (ok / ko / warn), items."""
    return await decisions.detail(kind, item_id)


@router.post("/inbox/{kind}/{item_id}/decision")
async def inbox_decision(
    kind: str, item_id: int, body: DecisionRequest, admin: dict = Depends(require_roles("admin"))
):
    """Approve or reject (reason required) through the domain's own rules."""
    return await decisions.decide(
        kind,
        item_id,
        body.approve,
        body.motif,
        admin,
        complement=body.complement,
        act=body.model_dump(include={"reference", "issued_at", "valid_from", "valid_to"}),
    )
