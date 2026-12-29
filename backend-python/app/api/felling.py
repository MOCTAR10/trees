"""Felling: the right to cut, the check before the cut, the custody ledger.

An inventoried tree is cut under the authorization of its annual cut block (loi 016/01
art. 14, 121 and 124); no text asks for a declaration. The agent checks the tree by its
number before cutting it, the Ministry follows the fellings as they happen, every handoff appends to the
custody ledger. The official record of a felling belongs to the SNTBG (arrêté 001/2023 art. 6).
"""

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import AwareDatetime, BaseModel, Field

from app.core.deps import require_roles
from app.core.inventory_model import KEPT_DESTINATIONS
from app.services import compliance, custody, db, proofs, timber_register

router = APIRouter()

CustodyEvent = Literal["avant_coupe", "abattu", "transporte", "receptionne", "transforme"]


class CustodyIn(BaseModel):
    tree_code: str = Field(..., min_length=1)
    event: CustodyEvent
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)
    #: Lodged in another tree: may be felled under the minimum diameter (art. 125).
    lodged: bool = False
    photo_url: str | None = None
    note: str | None = None
    #: Reference or QR content given by the SNTBG (arrêté 001/2023 art. 8).
    sntbg_ref: str | None = Field(None, max_length=2000)
    #: Time on the phone, and a key of its own: a record kept without network is sent later, once.
    happened_at: AwareDatetime | None = None
    client_key: str | None = Field(None, max_length=100)


class SntbgRefIn(BaseModel):
    sntbg_ref: str = Field(..., min_length=1, max_length=2000, pattern=r"\S")


def _company_id(user: dict) -> int | None:
    company_id = user.get("company_id")
    if company_id is None and user["role"] == "company":
        company_id = user["id"]
    return company_id


@router.get("/aac-options")
async def aac_options(user: dict = Depends(require_roles("company"))):
    """AACs of the company's titles, with whether felling is allowed now (art. 14)."""
    org_id = user.get("organization_id")
    if org_id is None:
        return []
    rows = await db.fetch_all(
        """
        SELECT b.id, b.label, b.status, b.campaign_year, u.label AS ufa_label,
               t.id AS title_id, t.title_type, t.reference AS title_reference,
               n.to_fell, n.kept, n.felled
        FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        CROSS JOIN LATERAL (
            SELECT count(*) FILTER (WHERE r.status = 'inventorie' AND NOT r.kept) AS to_fell,
                   count(*) FILTER (WHERE r.status = 'inventorie' AND r.kept) AS kept,
                   count(*) FILTER (WHERE r.status <> 'inventorie') AS felled
            FROM (SELECT status, COALESCE(inventory_destination = ANY($2::text[]), FALSE) AS kept
                    FROM tree_registry WHERE aac_id = b.id) r
        ) n
        WHERE t.holder_org_id = $1
        ORDER BY b.campaign_year DESC NULLS LAST, b.label
        """,
        org_id,
        list(KEPT_DESTINATIONS),
    )
    out = []
    for r in rows:
        item = dict(r)
        item["blocker"] = await compliance.authorization_gate(item["id"], org_id)
        item["authorization"] = await compliance.verified_permit(item["id"])
        out.append(item)
    return out


@router.post("/events")
async def record_event(
    body: CustodyIn,
    user: dict = Depends(require_roles("operator", "company")),
):
    tree = await db.fetch_one(
        "SELECT * FROM tree_registry WHERE tree_code=$1", body.tree_code.strip()
    )
    if tree is None:
        raise HTTPException(status_code=404, detail="Arbre inconnu au registre")
    if not custody.holds(await custody.acting_user(user), dict(tree)):
        raise HTTPException(status_code=403, detail="Grume détenue par une autre organisation")
    if body.client_key:
        sent = await db.fetch_one(
            "SELECT id, tree_code, event, created_at FROM custody_events WHERE client_key = $1",
            body.client_key,
        )
        if sent is not None:
            return dict(sent)
    now = datetime.now(UTC)
    happened_at = min(body.happened_at or now, now)
    if body.event in ("avant_coupe", "abattu"):
        reason = await custody.felling_refusal(
            dict(tree), before_cut=body.event == "avant_coupe", on=happened_at.date()
        )
    else:
        reason = custody.refusal(body.event, tree["status"])
    if reason is not None:
        raise HTTPException(status_code=409, detail=reason)
    event = await db.fetch_one(
        """
        INSERT INTO custody_events (tree_code, event, actor_id, geom, photo_url, note, sntbg_ref,
                                    happened_at, client_key)
        VALUES ($1, $2, $3, CASE WHEN $4::float8 IS NULL OR $5::float8 IS NULL THEN NULL
                                ELSE ST_SetSRID(ST_MakePoint($4::float8, $5::float8), 4326) END, $6, $7, $8,
                $9, $10)
        RETURNING id, tree_code, event, created_at
        """,
        body.tree_code.strip(),
        body.event,
        user["id"],
        body.longitude,
        body.latitude,
        body.photo_url,
        body.note,
        (body.sntbg_ref or "").strip() or None,
        happened_at,
        body.client_key,
    )
    if body.event == "avant_coupe":
        return dict(event)
    await db.execute(
        "UPDATE tree_registry SET status=$1, updated_at=now() WHERE tree_code=$2",
        body.event,
        body.tree_code.strip(),
    )
    if body.event == "abattu":
        # Felling date and stump location, the first time the stem is cut. No number is made:
        # the DF10 is the Inspection Provinciale's (art. 132), the reference the SNTBG's.
        await db.execute(
            "UPDATE tree_registry SET felled_at = COALESCE(felled_at, $4), lodged = $5,"
            " stump_geom = COALESCE(stump_geom, CASE WHEN $2::float8 IS NULL OR $3::float8 IS NULL"
            "   THEN NULL ELSE ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326) END)"
            " WHERE tree_code = $1",
            body.tree_code.strip(),
            body.longitude,
            body.latitude,
            happened_at,
            body.lodged,
        )
    return dict(event)


@router.post("/events/{event_id}/photo", status_code=201)
async def attach_photo(
    event_id: int,
    file: UploadFile = File(..., description="JPEG pris au pied de l'arbre, 10 Mo au plus"),
    user: dict = Depends(require_roles("operator", "company")),
):
    """Optional photo of the trunk and its number, taken before the cut."""
    data = await file.read(proofs.MAX_BYTES + 1)
    return await proofs.attach_tree_photo(event_id, data, user)


@router.patch("/trees/{tree_code}/sntbg")
async def set_sntbg_reference(
    tree_code: str,
    body: SntbgRefIn,
    user: dict = Depends(require_roles("operator", "company")),
):
    """Reference given by the SNTBG for a felling already followed here."""
    tree = await db.fetch_one("SELECT * FROM tree_registry WHERE tree_code=$1", tree_code.strip())
    if tree is None:
        raise HTTPException(status_code=404, detail="Arbre inconnu au registre")
    if not custody.holds(await custody.acting_user(user), dict(tree)):
        raise HTTPException(status_code=403, detail="Grume détenue par une autre organisation")
    row = await db.fetch_one(
        "UPDATE custody_events SET sntbg_ref = $2 WHERE id = (SELECT id FROM custody_events"
        " WHERE tree_code = $1 AND event = 'abattu' ORDER BY id DESC LIMIT 1)"
        " RETURNING tree_code, sntbg_ref",
        tree_code.strip(),
        body.sntbg_ref.strip(),
    )
    if row is None:
        raise HTTPException(status_code=409, detail="Aucun abattage enregistré pour cet arbre")
    return dict(row)


@router.get("/trees")
async def list_trees(
    status: str | None = Query(None),
    user: dict = Depends(require_roles("company", "admin", "operator")),
):
    company_id = _company_id(user)
    if user["role"] == "admin":
        rows = await db.fetch_all(
            "SELECT id, tree_code, marking_type, species_scientific_name, measured_dbh_cm,"
            " status, permit_number, aac_label, aac_id, inventory_destination, painted_number,"
            " ST_Y(geom) AS latitude,"
            " ST_X(geom) AS longitude, created_at FROM tree_registry"
            + (" WHERE status = $1" if status else "")
            + " ORDER BY created_at DESC LIMIT 500",
            *([status] if status else []),
        )
    else:
        rows = await db.fetch_all(
            "SELECT id, tree_code, marking_type, species_scientific_name, measured_dbh_cm,"
            " status, permit_number, aac_label, aac_id, inventory_destination, painted_number,"
            " ST_Y(geom) AS latitude,"
            " ST_X(geom) AS longitude, created_at, custodian_org_id FROM tree_registry"
            " WHERE (custodian_org_id = $2 OR (custodian_org_id IS NULL AND company_id = $1))"
            + (" AND status = $3" if status else "")
            + f" ORDER BY created_at DESC LIMIT {5000 if status else 500}",
            company_id,
            user.get("organization_id"),
            *([status] if status else []),
        )
    trees = [
        {**dict(r), "species_common": timber_register.common_name(r["species_scientific_name"])}
        for r in rows
    ]
    if status == "inventorie" and user["role"] != "admin":
        await custody.add_refusals(trees)
    return trees


@router.get("/trees/nearby")
async def nearby_trees(
    latitude: float | None = Query(None, ge=-90, le=90),
    longitude: float | None = Query(None, ge=-180, le=180),
    q: str | None = Query(None, max_length=200),
    status: str | None = Query(None),
    limit: int = Query(20, ge=1, le=100),
    user: dict = Depends(require_roles("company", "admin", "operator")),
):
    """Trees around the agent, or by tree number: the number on the trunk confirms."""
    return await custody.nearby(user, latitude, longitude, q, status, limit)


@router.get("/trees/{tree_code}")
async def get_tree(
    tree_code: str,
    user: dict = Depends(require_roles("company", "admin", "operator")),
):
    """One log: holder, status, custody history, open transport and next action."""
    out = await custody.lookup(tree_code.strip(), user)
    if out is None:
        raise HTTPException(status_code=404, detail="Arbre inconnu au registre")
    if user["role"] != "admin" and not out["is_holder"] and not out["can_receive"]:
        raise HTTPException(status_code=403, detail="Grume détenue par une autre organisation")
    return out
