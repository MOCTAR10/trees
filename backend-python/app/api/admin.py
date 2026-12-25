"""Admin interface: user & cooperative management + platform stats."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.core import security
from app.core.deps import require_roles
from app.services import authorities, db, decisions, ministry

router = APIRouter()

VALID_ROLES = {"operator", "cooperative", "company", "admin"}
_USER_COLUMNS = (
    "id, email, display_name, role, is_active, cooperative_id, company_id, organization_id, "
    "first_name, last_name, matricule, created_at"
)


class CreateUserRequest(BaseModel):
    email: str
    display_name: str | None = None
    password: str
    first_name: str | None = None
    last_name: str | None = None
    matricule: str | None = None
    role: str
    cooperative_id: int | None = None
    company_id: int | None = None
    organization_id: int | None = None


class UpdateUserRequest(BaseModel):
    is_active: bool | None = None
    display_name: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    matricule: str | None = None
    role: str | None = None
    password: str | None = None
    cooperative_id: int | None = None
    organization_id: int | None = None


@router.post("/users", status_code=201)
async def create_user(body: CreateUserRequest, _admin: dict = Depends(require_roles("admin"))):
    if body.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Rôle invalide: {body.role}")
    if body.role == "cooperative" and body.cooperative_id is None:
        raise HTTPException(
            status_code=400, detail="Un utilisateur coopérative doit référencer une coopérative"
        )
    if body.cooperative_id is not None:
        coop = await db.fetch_one(
            "SELECT id FROM community_cooperatives WHERE id=$1", body.cooperative_id
        )
        if coop is None:
            raise HTTPException(status_code=404, detail="Coopérative introuvable")
    if body.organization_id is not None:
        org = await db.fetch_one("SELECT id FROM organizations WHERE id=$1", body.organization_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation introuvable")

    first = (body.first_name or "").strip() or None
    last = (body.last_name or "").strip() or None
    display = (body.display_name or "").strip() or " ".join(p for p in (first, last) if p)
    if not display:
        raise HTTPException(status_code=422, detail="Nom affiché ou prénom/nom requis")

    existing = await db.fetch_one("SELECT id FROM users WHERE email=$1", body.email)
    if existing is not None:
        raise HTTPException(status_code=409, detail="Cet email est déjà utilisé")

    row = await db.fetch_one(
        """
        INSERT INTO users
            (email, display_name, role, password_hash, cooperative_id, company_id, organization_id,
             first_name, last_name, matricule)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id, email, display_name, role, cooperative_id, company_id, organization_id,
                  first_name, last_name, matricule, created_at
        """,
        body.email,
        display,
        body.role,
        security.hash_password(body.password),
        body.cooperative_id,
        body.company_id,
        body.organization_id,
        first,
        last,
        (body.matricule or "").strip() or None,
    )
    return dict(row)


@router.get("/users")
async def list_users(admin: dict = Depends(require_roles("admin"))):
    rows = await db.fetch_all(f"SELECT {_USER_COLUMNS} FROM users ORDER BY id")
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

    sets: list[str] = []
    values: list = []
    if body.is_active is not None:
        sets.append(f"is_active=${len(values) + 1}")
        values.append(body.is_active)
    if body.display_name is not None:
        sets.append(f"display_name=${len(values) + 1}")
        values.append(body.display_name)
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
        values.append(security.hash_password(body.password))
    if body.cooperative_id is not None:
        coop = await db.fetch_one(
            "SELECT id FROM community_cooperatives WHERE id=$1", body.cooperative_id
        )
        if coop is None:
            raise HTTPException(status_code=404, detail="Coopérative introuvable")
        sets.append(f"cooperative_id=${len(values) + 1}")
        values.append(body.cooperative_id)
    if body.organization_id is not None:
        org = await db.fetch_one("SELECT id FROM organizations WHERE id=$1", body.organization_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation introuvable")
        sets.append(f"organization_id=${len(values) + 1}")
        values.append(body.organization_id)

    if not sets:
        raise HTTPException(status_code=400, detail="Aucune modification fournie")

    values.append(user_id)
    row = await db.fetch_one(
        f"UPDATE users SET {', '.join(sets)} WHERE id=${len(values)} RETURNING {_USER_COLUMNS}",
        *values,
    )
    return dict(row)


@router.get("/cooperatives")
async def list_cooperatives(admin: dict = Depends(require_roles("admin"))):
    rows = await db.fetch_all(
        "SELECT id, cooperative_name, profile_type, capacity_kg_per_day, is_certified, "
        "ST_Y(geom) AS latitude, ST_X(geom) AS longitude "
        "FROM community_cooperatives ORDER BY cooperative_name"
    )
    return [dict(r) for r in rows]


@router.get("/stats")
async def stats(admin: dict = Depends(require_roles("admin"))):
    row = await db.fetch_one(
        """
        SELECT
            (SELECT count(*) FROM users) AS users,
            (SELECT count(*) FROM community_cooperatives) AS cooperatives,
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
    _admin: dict = Depends(require_roles("admin")),
):
    """Every pending file with its competent authority and province."""
    return await ministry.inbox_items(kind, province)


@router.get("/provinces")
async def provinces(_admin: dict = Depends(require_roles("admin"))):
    """The 9 provinces with the organisations holding titles there."""
    return await ministry.provinces_summary()


class DecisionRequest(BaseModel):
    approve: bool
    motif: str | None = None
    complement: bool = False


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
        kind, item_id, body.approve, body.motif, admin, complement=body.complement
    )
