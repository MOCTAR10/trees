"""Organization registry: presets, Ministry creation wizard, self-service views."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.core import fr_format, security
from app.core.deps import require_roles
from app.services import accounts, compliance, db, inventory_import, ministry, title_rules
from app.services.compliance import DOC_STATUS_SQL

router = APIRouter()

_ORG_COLUMNS = (
    "o.id, o.org_type, o.name, o.legal_form, o.registration_no, o.tax_id, o.email, o.phone, "
    "o.address, o.is_national, o.profile_code, o.is_active, o.created_by, o.created_at"
)


class OrganizationIn(BaseModel):
    name: str = Field(..., max_length=200)
    profile_code: str | None = None
    legal_form: str | None = None
    registration_no: str | None = None
    tax_id: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    is_national: bool | None = None
    user_id: int | None = None


class OrganizationPatch(BaseModel):
    name: str | None = Field(None, max_length=200)
    profile_code: str | None = None
    legal_form: str | None = None
    registration_no: str | None = None
    tax_id: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    is_national: bool | None = None


def _org_fields(values: dict) -> dict:
    """Text without stray spaces, empty kept as « not given », contact address checked."""
    out = {k: v if isinstance(v, bool) else (v or "").strip() or None for k, v in values.items()}
    if "name" in out and not out["name"]:
        raise HTTPException(status_code=422, detail="Nom de l'organisation requis")
    if out.get("email"):
        out["email"] = accounts.clean_email(out["email"])
    return out


def require_org(user: dict) -> int | None:
    org_id = user.get("organization_id")
    if org_id is None:
        raise HTTPException(
            status_code=409,
            detail="Aucune organisation liée à ce compte — le Ministère doit créer"
            " l'organisation puis la lier au compte avant toute opération",
        )
    return org_id


async def _resolve_doc_labels(codes: list[str]) -> dict[str, str]:
    if not codes:
        return {}
    rows = await db.fetch_all(
        "SELECT code, label FROM document_types WHERE code = ANY($1::text[])",
        codes,
    )
    return {r["code"]: r["label"] for r in rows}


async def _profile_payload(row: dict) -> dict:
    labels = await _resolve_doc_labels(row["doc_required"] or [])
    payload = dict(row)
    payload["doc_required"] = [
        {"code": c, "label": labels.get(c, c)} for c in (row["doc_required"] or [])
    ]
    return payload


@router.get("/profiles")
async def list_profiles(_user: dict = Depends(require_roles("company", "admin"))):
    rows = await db.fetch_all(
        "SELECT code, label, org_type, activities, allowed_title_types,"
        " doc_required, enabled_modules, obligations, description"
        " FROM org_profiles ORDER BY code"
    )
    return [await _profile_payload(row) for row in rows]


@router.post("", status_code=201)
async def create_organization(body: OrganizationIn, admin: dict = Depends(require_roles("admin"))):
    if not body.profile_code:
        raise HTTPException(status_code=422, detail="Profil requis")
    profile = await db.fetch_one("SELECT * FROM org_profiles WHERE code = $1", body.profile_code)
    if profile is None:
        raise HTTPException(status_code=404, detail="Profil introuvable")
    fields = _org_fields(body.model_dump(exclude={"user_id", "profile_code"}))
    await accounts.check_organisation(fields["name"], fields["tax_id"], fields["registration_no"])

    row = await db.fetch_one(
        """
        INSERT INTO organizations
            (org_type, name, legal_form, registration_no, tax_id, email, phone, address,
             profile_code, created_by, is_national)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING id, org_type, profile_code
        """,
        profile["org_type"],
        fields["name"],
        fields["legal_form"],
        fields["registration_no"],
        fields["tax_id"],
        fields["email"],
        fields["phone"],
        fields["address"],
        body.profile_code,
        admin["id"],
        fields["is_national"],
    )

    checklist = await _insert_checklist(row["id"], profile["doc_required"] or [])

    linked = None
    if body.user_id is not None:
        linked = await db.fetch_one(
            "UPDATE users SET organization_id = $1 WHERE id = $2 AND role = 'company'"
            " RETURNING id, email, display_name",
            row["id"],
            body.user_id,
        )
        if linked is None:
            raise HTTPException(
                status_code=400, detail="user_id ne pointe pas vers un compte entreprise"
            )

    return {
        "organization": {
            "id": row["id"],
            "org_type": row["org_type"],
            "profile_code": row["profile_code"],
        },
        "checklist": checklist,
        "linked_user": dict(linked) if linked else None,
    }


async def _insert_checklist(org_id: int, doc_required: list[str]) -> list[dict]:
    checklist: list[dict] = []
    for code in doc_required:
        await db.execute(
            """
            INSERT INTO legal_documents
                (scope_type, scope_id, doc_type, status)
            VALUES ('company', $1, $2, 'manquant')
            """,
            org_id,
            code,
        )
        checklist.append({"doc_type": code, "status": "manquant"})
    return checklist


@router.get("")
async def list_organizations(_admin: dict = Depends(require_roles("admin"))):
    rows = await db.fetch_all(
        f"SELECT {_ORG_COLUMNS}, p.label AS profile_label"
        " FROM organizations o"
        " LEFT JOIN org_profiles p ON p.code = o.profile_code"
        " ORDER BY o.id"
    )
    return [dict(r) for r in rows]


class AccountIn(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=8)
    role: Literal["company", "operator"] = "operator"
    first_name: str | None = None
    last_name: str | None = None
    display_name: str | None = None
    matricule: str | None = None


async def _labelled_warnings(org_id: int) -> list[dict]:
    """Org warnings with the French label of each document and tax."""
    warnings = await compliance.assess_org_warnings(org_id)
    docs = {
        r["code"]: r["label"] for r in await db.fetch_all("SELECT code, label FROM document_types")
    }
    for w in warnings:
        if w.get("doc_type"):
            w["label"] = docs.get(w["doc_type"], w["doc_type"])
        elif w.get("tax_type"):
            w["label"] = fr_format.TAX_TYPE_LABEL.get(w["tax_type"], w["tax_type"])
    return warnings


@router.get("/directory")
async def directory(
    province: str | None = Query(None),
    org_type: str | None = Query(None, alias="type"),
    _admin: dict = Depends(require_roles("admin")),
):
    """Organisations with type, profile, provinces of their titles and health."""
    return await ministry.organisations(province, org_type)


def _title_findings(title: dict, org: dict) -> list[str]:
    """What the texts oppose to a title asked for or in force, or leave to verify."""
    if title["status"] not in ("demande", "exploration", "provisoire", "actif"):
        return []
    refusal = title_rules.holder_refusal(title["title_type"], org)
    return ([refusal] if refusal else []) + title_rules.holder_findings(title["title_type"], org)


@router.get("/{org_id}/sheet")
async def organisation_sheet(org_id: int, _admin: dict = Depends(require_roles("admin"))):
    """One place for the Ministry: titles (with province), compliance, accounts, certifications."""
    entries = [o for o in await ministry.organisations() if o["id"] == org_id]
    if not entries:
        raise HTTPException(status_code=404, detail="Organisation introuvable")
    titles = await db.fetch_all(
        """
        SELECT t.id, t.title_type, t.reference, t.status, t.zone, t.surface_ha,
               v.province_code, v.province_source, a.name AS province_name
        FROM forest_titles t
        LEFT JOIN v_title_province v ON v.title_id = t.id
        LEFT JOIN admin_areas a ON a.code = v.province_code
        WHERE t.holder_org_id = $1
        ORDER BY t.created_at DESC
        """,
        org_id,
    )
    logins = await db.fetch_all(
        "SELECT id, email, display_name, first_name, last_name, matricule, role, is_active,"
        " created_at, last_login_at, organization_id"
        " FROM users WHERE organization_id = $1 ORDER BY role, display_name",
        org_id,
    )
    certifications = await db.fetch_all(
        "SELECT id, scheme, cert_type, status, valid_to FROM certifications WHERE org_id = $1"
        " ORDER BY created_at DESC",
        org_id,
    )
    return {
        **entries[0],
        "titles": [{**dict(t), "findings": _title_findings(dict(t), entries[0])} for t in titles],
        "accounts": [dict(a) for a in logins],
        "pending": await ministry.pending_of(org_id),
        "certifications": [dict(c) for c in certifications],
        "inventory_imports": await inventory_import.list_imports(org_id),
        "warnings": await _labelled_warnings(org_id),
    }


@router.post("/{org_id}/accounts", status_code=201)
async def create_linked_account(
    org_id: int, body: AccountIn, _admin: dict = Depends(require_roles("admin"))
):
    """Create a login already attached to the organisation (agent or manager)."""
    org = await db.fetch_one("SELECT id, org_type, name FROM organizations WHERE id = $1", org_id)
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation introuvable")
    return await _create_account(dict(org), body)


async def _create_account(org: dict, body: AccountIn, employer: int | None = None) -> dict:
    email = await accounts.free_email(body.email)
    accounts.check_password(body.password)
    first = (body.first_name or "").strip() or None
    last = (body.last_name or "").strip() or None
    display = (body.display_name or "").strip() or " ".join(p for p in (first, last) if p)
    if body.role == "company" and not display:
        display = org["name"]
    if not display:
        raise HTTPException(status_code=422, detail="Prénom et nom requis")
    if body.role == "operator" and employer is None:
        employer = await accounts.employer_of(org["id"])
    row = await db.fetch_one(
        """
        INSERT INTO users
            (email, display_name, role, password_hash, organization_id, first_name, last_name, matricule,
             company_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, email, display_name, role, organization_id, first_name, last_name, matricule,
                  company_id
        """,
        email,
        display,
        body.role,
        security.hash_password(body.password),
        org["id"],
        first,
        last,
        (body.matricule or "").strip() or None,
        employer if body.role == "operator" else None,
    )
    if body.role == "company":
        await accounts.adopt_agents(org["id"], row["id"])
    return dict(row)


class AgentIn(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=8)
    first_name: str = Field(..., min_length=1)
    last_name: str = Field(..., min_length=1)
    matricule: str | None = None


class AgentPatch(BaseModel):
    is_active: bool


_AGENT_COLS = (
    "id, email, display_name, first_name, last_name, matricule, is_active, created_at,"
    " (SELECT max(s.created_at) FROM tree_scans s WHERE s.user_id = users.id) AS last_scan_at"
)


@router.get("/me/agents")
async def my_agents(user: dict = Depends(require_roles("company"))):
    """Field agents of the company (active first)."""
    org_id = require_org(user)
    rows = await db.fetch_all(
        f"SELECT {_AGENT_COLS} FROM users WHERE organization_id = $1 AND role = 'operator'"
        " ORDER BY is_active DESC, display_name",
        org_id,
    )
    return [dict(r) for r in rows]


@router.post("/me/agents", status_code=201)
async def create_my_agent(body: AgentIn, user: dict = Depends(require_roles("company"))):
    """The company opens a field agent account itself (employer = this company)."""
    org_id = require_org(user)
    org = await db.fetch_one("SELECT id, org_type, name FROM organizations WHERE id = $1", org_id)
    account = AccountIn(
        email=body.email,
        password=body.password,
        role="operator",
        first_name=body.first_name,
        last_name=body.last_name,
        matricule=body.matricule,
    )
    return await _create_account(dict(org), account, employer=user["id"])


@router.patch("/me/agents/{agent_id}")
async def update_my_agent(
    agent_id: int, body: AgentPatch, user: dict = Depends(require_roles("company"))
):
    """Suspend or reactivate an agent of the company (the history of an agent who leaves is kept)."""
    org_id = require_org(user)
    row = await db.fetch_one(
        f"UPDATE users SET is_active = $1 WHERE id = $2 AND organization_id = $3"
        f" AND role = 'operator' RETURNING {_AGENT_COLS}",
        body.is_active,
        agent_id,
        org_id,
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Agent introuvable dans votre organisation")
    return dict(row)


@router.get("/me")
async def my_organization(user: dict = Depends(require_roles("company", "operator"))):
    org_id = require_org(user)
    return await _org_detail(org_id, user)


@router.get("/me/titles")
async def my_titles(user: dict = Depends(require_roles("company", "operator"))):
    org_id = require_org(user)
    rows = await db.fetch_all(
        "SELECT id, title_type, reference, zone, surface_ha, status,"
        " exploration_start, exploration_end, cpaet_start, cpaet_end,"
        " pa_approved_at, grant_ref, grant_date, created_at"
        " FROM forest_titles WHERE holder_org_id = $1 ORDER BY created_at DESC",
        org_id,
    )
    return [dict(r) for r in rows]


@router.get("/me/documents")
async def my_documents(user: dict = Depends(require_roles("company", "operator"))):
    org_id = require_org(user)
    rows = await db.fetch_all(
        "SELECT id, scope_type, scope_id, doc_type, authority, reference,"
        f" issued_at, expires_at, {DOC_STATUS_SQL} AS status, created_at"
        " FROM legal_documents WHERE scope_type = 'company' AND scope_id = $1"
        " ORDER BY created_at DESC",
        org_id,
    )
    return [dict(r) for r in rows]


@router.patch("/{org_id}")
async def update_organization(
    org_id: int, body: OrganizationPatch, _admin: dict = Depends(require_roles("admin"))
):
    """The Ministry corrects the identity of an organisation; only what is sent changes."""
    current = await db.fetch_one(
        f"SELECT {_ORG_COLUMNS} FROM organizations o WHERE o.id = $1", org_id
    )
    if current is None:
        raise HTTPException(status_code=404, detail="Organisation introuvable")
    fields = _org_fields(body.model_dump(exclude_unset=True))
    if not fields:
        raise HTTPException(status_code=400, detail="Aucune modification fournie")
    if {"name", "tax_id", "registration_no"} & fields.keys():
        after = {**dict(current), **fields}
        await accounts.check_organisation(
            after["name"], after["tax_id"], after["registration_no"], org_id
        )
    profile = None
    if "profile_code" in fields and fields["profile_code"] != current["profile_code"]:
        profile = await db.fetch_one(
            "SELECT * FROM org_profiles WHERE code = $1", fields["profile_code"]
        )
        if profile is None:
            raise HTTPException(status_code=404, detail="Profil introuvable")
        if profile["org_type"] != current["org_type"]:
            raise HTTPException(
                status_code=409,
                detail="Une entreprise ne devient pas une communauté (ni l'inverse) :"
                " enregistrez une autre organisation",
            )
        await _check_titles_held(org_id, profile)
    sets = ", ".join(f"{column} = ${n}" for n, column in enumerate(fields, start=2))
    await db.execute(f"UPDATE organizations SET {sets} WHERE id = $1", org_id, *fields.values())
    if profile is not None:
        await _renew_checklist(org_id, profile["doc_required"] or [])
    return await _org_detail(org_id, _admin)


async def _check_titles_held(org_id: int, profile: dict) -> None:
    """A profile must permit the titles the organisation asks for or holds."""
    held = await db.fetch_all(
        "SELECT DISTINCT title_type FROM forest_titles WHERE holder_org_id = $1"
        " AND status IN ('demande', 'exploration', 'provisoire', 'actif') ORDER BY title_type",
        org_id,
    )
    allowed = profile["allowed_title_types"] or []
    outside = [r["title_type"] for r in held if r["title_type"] not in allowed]
    if outside:
        raise HTTPException(
            status_code=409,
            detail=f"Le profil « {profile['label']} » ne permet pas les titres"
            f" {', '.join(outside)} de cette organisation : concluez-les d'abord",
        )


async def _renew_checklist(org_id: int, required: list[str]) -> None:
    """After a change of profile: the documents never filed are asked for again, those filed stay."""
    await db.execute(
        "DELETE FROM legal_documents WHERE scope_type = 'company' AND scope_id = $1"
        " AND status = 'manquant' AND NOT (doc_type = ANY($2::text[]))",
        org_id,
        required,
    )
    held = await db.fetch_all(
        "SELECT DISTINCT doc_type FROM legal_documents"
        " WHERE scope_type = 'company' AND scope_id = $1",
        org_id,
    )
    known = {r["doc_type"] for r in held}
    await _insert_checklist(org_id, [code for code in required if code not in known])


@router.get("/{org_id}")
async def get_organization(org_id: int, user: dict = Depends(require_roles("company", "admin"))):
    if user["role"] == "company" and user.get("organization_id") != org_id:
        raise HTTPException(status_code=403, detail="Organisation d'un autre compte")
    return await _org_detail(org_id, user)


async def _org_detail(org_id: int, _user: dict) -> dict:
    row = await db.fetch_one(
        f"SELECT {_ORG_COLUMNS}, p.label AS profile_label, p.allowed_title_types"
        " FROM organizations o"
        " LEFT JOIN org_profiles p ON p.code = o.profile_code"
        " WHERE o.id = $1",
        org_id,
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Organisation introuvable")
    required = [
        {
            "doc_type": piece["code"],
            "label": piece["label"] or piece["code"],
            "scope_type": piece["scope_type"],
            "status": piece["status"],
            "record_type": piece["record_type"],
            "record_id": piece["record_id"],
            "document_id": piece["record_id"] if piece["record_type"] == "document" else None,
        }
        for piece in await compliance.required_pieces(org_id)
    ]
    return {"organization": dict(row), "checklist": required}
