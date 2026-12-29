"""Company interface: own residues and compliance space."""

from fastapi import APIRouter, Depends, HTTPException

from app.core.deps import require_roles
from app.services import company_space, db

router = APIRouter()


@router.get("/profile")
async def my_company(user: dict = Depends(require_roles("company", "operator"))):
    """Organization backing the header (role badge + company name).

    Company accounts own their row; operators inherit their company.
    """
    if user.get("organization_id") is not None:
        org = await db.fetch_one(
            "SELECT name FROM organizations WHERE id = $1", user["organization_id"]
        )
        if org is not None:
            return {"organization": org["name"], "organization_type": "company"}
    company_id = user.get("company_id")
    if company_id is None and user["role"] == "company":
        company_id = user["id"]
    if company_id is None:
        raise HTTPException(status_code=404, detail="Aucune entreprise associée")
    row = await db.fetch_one("SELECT display_name FROM users WHERE id=$1", company_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Entreprise introuvable")
    return {"organization": row["display_name"], "organization_type": "company"}


@router.get("/residues")
async def my_residues(company: dict = Depends(require_roles("company"))):
    rows = await db.fetch_all(
        """
        SELECT id, species_scientific_name, measured_dbh_cm, estimated_height_m,
               (coalesce(weight_branches_fine_kg, 0) + coalesce(weight_branches_thick_kg, 0)
                + coalesce(weight_bark_kg, 0) + coalesce(weight_foliar_kg, 0)
                + coalesce(weight_roots_kg, 0)) AS residue_biomass_kg,
               status, tree_code,
               (SELECT r.painted_number FROM tree_registry r
                 WHERE r.tree_code = tree_scans_and_residues.tree_code) AS painted_number,
               ST_Y(geom) AS latitude, ST_X(geom) AS longitude, created_at
        FROM tree_scans_and_residues
        WHERE logging_company_id = $1
        ORDER BY created_at DESC
        LIMIT 200
        """,
        company["id"],
    )
    return [dict(r) for r in rows]


@router.get("/space")
async def my_space(user: dict = Depends(require_roles("company"))):
    """Actions due, Ministry decisions received and open anomalies."""
    return await company_space.space(user)
